<?php

declare(strict_types=1);

namespace App\Http;

use App\Auth\AuthContext;
use App\Auth\AuthService;
use App\Policy\PolicyDecision;
use App\Security\HttpSecurity;
use App\Security\RateLimiter;
use PDO;
use Throwable;

/**
 * Versioned /api/v1 router implementing:
 * CORS -> Rate Limit -> Auth -> CSRF (cookie) -> Password Rotation Gate -> Policy -> Schema Validation -> Idempotency -> Controller.
 */
final class Router
{
    /** @var list<array<string, mixed>> */
    private array $routes = [];
    private IdempotencyService $idempotency;
    private RateLimiter $rateLimiter;

    public function __construct(
        private readonly PDO $pdo,
        private readonly AuthService $auth
    ) {
        $this->idempotency = new IdempotencyService($pdo);
        $this->rateLimiter = new RateLimiter($pdo);
    }

    /**
     * Register a v1 route. Protected routes deny by default if policy is omitted.
     *
     * @param array{
     *   auth?: bool,
     *   allowDuringPasswordChange?: bool,
     *   policy?: callable(AuthContext, Request): PolicyDecision,
     *   rateLimit?: array{bucket: string, max: int, window: int, lockout: int},
     *   schema?: array<string, mixed>,
     *   idempotent?: bool
     * } $options
     */
    public function add(string $method, string $pattern, callable $handler, array $options = []): void
    {
        $regex = '#^' . preg_replace('/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/', '(?P<$1>[^/]+)', $pattern) . '$#';
        $this->routes[] = [
            'method' => strtoupper($method),
            'pattern' => $pattern,
            'regex' => $regex,
            'handler' => $handler,
            'options' => $options,
        ];
    }

    public function dispatch(Request $request, bool $enforceHttpTransport = false): Response
    {
        try {
            if ($enforceHttpTransport) {
                HttpSecurity::emitSecurityHeaders(true);
                HttpSecurity::enforceCors();
            }

            $matchedRoute = null;
            $pathMatchedDifferentMethod = false;
            $routeParams = [];

            foreach ($this->routes as $route) {
                if (preg_match($route['regex'], $request->path, $matches)) {
                    if ($route['method'] === $request->method) {
                        $matchedRoute = $route;
                        foreach ($matches as $key => $val) {
                            if (is_string($key)) {
                                $routeParams[$key] = $val;
                            }
                        }
                        break;
                    }
                    $pathMatchedDifferentMethod = true;
                }
            }

            if ($matchedRoute === null) {
                if ($pathMatchedDifferentMethod) {
                    throw new ApiException(405, 'METHOD_NOT_ALLOWED', 'HTTP method not allowed for this route.');
                }
                throw new ApiException(404, 'NOT_FOUND', 'Endpoint not found.');
            }

            $request->routeParams = $routeParams;
            $options = $matchedRoute['options'];

            // 1. Optional per-route IP rate limit middleware before auth
            if (isset($options['rateLimit'])) {
                $rl = $options['rateLimit'];
                $scope = RateLimiter::scopeKey((string)$rl['bucket'], $request->clientIp);
                $status = $this->rateLimiter->hit($scope, (int)$rl['max'], (int)$rl['window'], (int)$rl['lockout']);
                if (!$status['allowed']) {
                    throw new ApiException(
                        429,
                        'RATE_LIMITED',
                        'Too many requests. Please try again later.',
                        [],
                        ['Retry-After' => (string)$status['retry_after']]
                    );
                }
            }

            // 2. Auth + Cookie CSRF middleware (exempts Bearer auth and cookieless/originless native clients)
            $requiresAuth = $options['auth'] ?? true;
            $bearerPresent = $request->bearerToken() !== null;
            $hasCookie = $request->header('cookie') !== null && trim((string)$request->header('cookie')) !== '';
            $hasOrigin = $request->header('origin') !== null && trim((string)$request->header('origin')) !== '';
            if (!$bearerPresent && $enforceHttpTransport && ($hasCookie || $hasOrigin)) {
                $methodUpper = strtoupper($request->method);
                if (!in_array($methodUpper, ['GET', 'HEAD', 'OPTIONS'], true)) {
                    $headerToken = $request->header('x-csrf-token');
                    $sessionToken = $_SESSION['csrf_token'] ?? null;
                    $cookieToken = $_COOKIE['XSRF-TOKEN'] ?? null;
                    if (!HttpSecurity::validateCsrfToken($methodUpper, $headerToken, $sessionToken, $cookieToken, false)) {
                        throw new ApiException(403, 'CSRF_INVALID', 'Invalid or missing CSRF token.');
                    }
                }
            }

            $context = $this->auth->authenticateRequest($request);
            $request->withAuthContext($context);

            if ($requiresAuth && !$context->isAuthenticated) {
                throw new ApiException(401, 'UNAUTHORIZED', 'Authentication required.');
            }

            if (
                $requiresAuth
                && $context->isAdmin()
                && $context->mustChangePassword
                && !($options['allowDuringPasswordChange'] ?? false)
            ) {
                throw new ApiException(
                    403,
                    'PASSWORD_CHANGE_REQUIRED',
                    'Password change required before continuing.'
                );
            }

            // 3. Deny-by-default central Policy middleware for authenticated routes
            if ($requiresAuth) {
                if (!isset($options['policy'])) {
                    throw new ApiException(403, 'FORBIDDEN', 'Route missing security policy.');
                }
                /** @var PolicyDecision $decision */
                $decision = ($options['policy'])($context, $request);
                $decision->requireAllowed();
            }

            // 4. Strict OpenAPI-mirrored input schema validation (rejects unknown fields)
            $validatedBody = $request->body();
            if (isset($options['schema'])) {
                $validatedBody = InputValidator::validate($request->body(), $options['schema']);
            }
            $validatedRequest = new Request(
                method: $request->method,
                path: $request->path,
                query: $request->query,
                jsonBody: $validatedBody,
                rawBody: $request->rawBody,
                headers: $request->headers,
                clientIp: $request->clientIp,
                routeParams: $request->routeParams
            );
            $validatedRequest->withAuthContext($context);

            // 5. Execute handler cleanly (with Idempotency-Key wrapper when enabled)
            $handler = $matchedRoute['handler'];
            if (!empty($options['idempotent'])) {
                $actorKey = $context->actorKey() . ':' . $request->clientIp;
                if ($context->isAuthenticated) {
                    $actorKey = $context->actorKey();
                }
                return $this->idempotency->execute($validatedRequest, $actorKey, fn(): Response => $handler($validatedRequest));
            }

            return $handler($validatedRequest);
        } catch (ApiException $e) {
            return Response::fromException($e);
        } catch (Throwable $e) {
            error_log('Unhandled v1 API error: ' . $e->getMessage());
            return Response::error(500, 'INTERNAL_ERROR', 'An internal server error occurred.');
        }
    }
}
