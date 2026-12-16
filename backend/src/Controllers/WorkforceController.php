<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Auth\AuthService;
use App\Auth\TokenService;
use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Policy\ExpensePolicy;
use App\Policy\SecurityFormPolicy;
use App\Repositories\WorkforceRepository;
use App\Security\PasswordHasher;
use App\Services\PayrollService;
use DateTimeImmutable;
use DateTimeZone;

/**
 * Thin v1 controller translating HTTP requests to repository/service calls. Zero SQL here.
 */
final class WorkforceController
{
    public function __construct(
        private readonly WorkforceRepository $repo,
        private readonly AuthService $auth,
        private readonly ?PayrollService $payrollService = null
    ) {
    }

    public function getMyProfile(Request $request): Response
    {
        $actor = $request->auth();
        $profile = $this->repo->findEmployeeWithSites((int)$actor->userId);
        if (!$profile) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }
        return Response::ok($profile);
    }

    public function getEmployeeById(Request $request): Response
    {
        $targetId = self::positiveIntParam($request, 'id');
        $profile = $this->repo->findEmployeeWithSites($targetId);
        if (!$profile) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }
        return Response::ok($profile);
    }

    public function listMyAttendance(Request $request): Response
    {
        $pg = $request->pagination();
        $res = $this->repo->listAttendanceByEmployee((int)$request->auth()->userId, $pg['per_page'], $pg['offset']);
        return Response::paginated($res['items'], $res['total'], $pg['page'], $pg['per_page']);
    }

    public function getEmployeeAttendance(Request $request): Response
    {
        $targetId = self::positiveIntParam($request, 'id');
        $pg = $request->pagination();
        $res = $this->repo->listAttendanceByEmployee($targetId, $pg['per_page'], $pg['offset']);
        return Response::paginated($res['items'], $res['total'], $pg['page'], $pg['per_page']);
    }

    public function getMySalary(Request $request): Response
    {
        return $this->buildSalaryResponse((int)$request->auth()->userId, $request);
    }

    public function getEmployeeSalary(Request $request): Response
    {
        return $this->buildSalaryResponse(self::positiveIntParam($request, 'id'), $request);
    }

    public function listMyExpenses(Request $request): Response
    {
        $pg = $request->pagination();
        $res = $this->repo->listExpenses((int)$request->auth()->userId, $pg['per_page'], $pg['offset']);
        return Response::paginated($res['items'], $res['total'], $pg['page'], $pg['per_page']);
    }

    public function getEmployeeExpenses(Request $request): Response
    {
        $targetId = self::positiveIntParam($request, 'id');
        $pg = $request->pagination();
        $res = $this->repo->listExpenses($targetId, $pg['per_page'], $pg['offset']);
        return Response::paginated($res['items'], $res['total'], $pg['page'], $pg['per_page']);
    }

    public function createMyExpense(Request $request): Response
    {
        $body = $request->body();
        $created = $this->repo->createExpense(
            employeeId: (int)$request->auth()->userId,
            category: (string)$body['category'],
            amountPaise: (int)$body['amount_paise'],
            description: (string)($body['description'] ?? ''),
            expenseDate: (string)$body['expense_date'],
            billNumber: isset($body['bill_number']) ? (string)$body['bill_number'] : null
        );
        return Response::created($created);
    }

    public function getMyExpenseById(Request $request): Response
    {
        $expenseId = self::positiveIntParam($request, 'id');
        $expense = $this->repo->findExpenseById($expenseId);
        if (!$expense) {
            throw new ApiException(404, 'EXPENSE_NOT_FOUND', 'Expense record not found.');
        }

        ExpensePolicy::view($request->auth(), (int)$expense['emp_id'])->requireAllowed();
        return Response::ok($expense);
    }

    public function listAllExpenses(Request $request): Response
    {
        $pg = $request->pagination();
        $status = isset($request->query['status']) ? trim((string)$request->query['status']) : null;
        if ($status !== null && $status !== '' && !in_array(strtoupper($status), ['ALL', 'PENDING', 'APPROVED', 'REJECTED'], true)) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid status filter.');
        }
        $res = $this->repo->listExpenses(null, $pg['per_page'], $pg['offset'], $status);
        return Response::paginated($res['items'], $res['total'], $pg['page'], $pg['per_page']);
    }

    public function updateExpenseStatus(Request $request): Response
    {
        $expenseId = self::positiveIntParam($request, 'id');
        $existing = $this->repo->findExpenseById($expenseId);
        if (!$existing) {
            throw new ApiException(404, 'EXPENSE_NOT_FOUND', 'Expense record not found.');
        }

        $nextStatus = (string)$request->body()['status'];
        $this->repo->updateExpenseStatus($expenseId, $nextStatus);
        $this->auth->repository()->recordAuditLog(
            (int)$request->auth()->userId,
            'EXPENSE_STATUS_UPDATED',
            'EXPENSE',
            $expenseId,
            (string)$existing['status'],
            $nextStatus,
            $request->clientIp
        );

        return Response::ok(['success' => true]);
    }

    public function getEmployeeLocation(Request $request): Response
    {
        $targetId = self::positiveIntParam($request, 'id');
        $loc = $this->repo->findEmployeeLatestLocation($targetId);
        if (!$loc) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }
        return Response::ok($loc);
    }

    public function listSecurityForms(Request $request): Response
    {
        $pg = $request->pagination();
        $actor = $request->auth();
        $ownerFilter = $actor->isAdmin() ? null : (int)$actor->userId;
        $res = $this->repo->listSecurityForms($ownerFilter, $pg['per_page'], $pg['offset']);
        return Response::paginated($res['items'], $res['total'], $pg['page'], $pg['per_page']);
    }

    public function createSecurityForm(Request $request): Response
    {
        $actor = $request->auth();
        $body = $request->body();
        self::assertValidSecurityFormItems($body);

        $ownerEmployeeId = $actor->isEmployee() ? (int)$actor->userId : null;
        $created = $this->repo->createSecurityForm($ownerEmployeeId, TokenService::generateUuidV4(), $body);
        return Response::created($created);
    }

    public function getSecurityFormById(Request $request): Response
    {
        $formId = self::positiveIntParam($request, 'id');
        $form = $this->repo->findSecurityFormById($formId);
        if (!$form) {
            throw new ApiException(404, 'SECURITY_FORM_NOT_FOUND', 'Security form not found.');
        }
        SecurityFormPolicy::viewOrModify($request->auth(), $form['employee_id'] !== null ? (int)$form['employee_id'] : null)
            ->requireAllowed();
        return Response::ok($form);
    }

    public function updateSecurityForm(Request $request): Response
    {
        $formId = self::positiveIntParam($request, 'id');
        $form = $this->repo->findSecurityFormById($formId);
        if (!$form) {
            throw new ApiException(404, 'SECURITY_FORM_NOT_FOUND', 'Security form not found.');
        }
        SecurityFormPolicy::viewOrModify($request->auth(), $form['employee_id'] !== null ? (int)$form['employee_id'] : null)
            ->requireAllowed();

        $body = $request->body();
        self::assertValidSecurityFormItems($body);
        $this->repo->updateSecurityForm($formId, $body);
        return Response::ok(['success' => true]);
    }

    public function deleteSecurityForm(Request $request): Response
    {
        $formId = self::positiveIntParam($request, 'id');
        $form = $this->repo->findSecurityFormById($formId);
        if (!$form) {
            throw new ApiException(404, 'SECURITY_FORM_NOT_FOUND', 'Security form not found.');
        }
        SecurityFormPolicy::viewOrModify($request->auth(), $form['employee_id'] !== null ? (int)$form['employee_id'] : null)
            ->requireAllowed();

        $this->repo->deleteSecurityForm($formId);
        return Response::ok(['success' => true]);
    }

    public function listInvoices(Request $request): Response
    {
        $pg = $request->pagination();
        $res = $this->repo->listInvoices($pg['per_page'], $pg['offset']);
        return Response::paginated($res['items'], $res['total'], $pg['page'], $pg['per_page']);
    }

    public function listAdmins(Request $request): Response
    {
        return Response::ok($this->repo->listAdmins());
    }

    public function createAdmin(Request $request): Response
    {
        $body = $request->body();
        $username = (string)$body['username'];
        if (!preg_match('/^[a-zA-Z0-9._@-]{3,64}$/', $username)) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid username.', [
                'username' => 'Username must be 3-64 characters using letters, digits, . _ @ -',
            ]);
        }

        if ($this->auth->repository()->findAdminByUsername($username)) {
            throw new ApiException(409, 'USERNAME_EXISTS', 'Username already exists.');
        }

        $isSuper = !empty($body['is_super_admin']) ? 1 : 0;
        $tempPassword = PasswordHasher::generateTemporaryPassword(16);
        $hash = PasswordHasher::hash($tempPassword);

        $pdo = $this->auth->repository()->pdo();
        $stmt = $pdo->prepare(
            'INSERT INTO admin_users (username, password_hash, is_super_admin, is_active, must_change_password) VALUES (?, ?, ?, 1, 1)'
        );
        $stmt->execute([$username, $hash, $isSuper]);
        $newId = (int)$pdo->lastInsertId();

        $this->auth->repository()->recordAuditLog(
            (int)$request->auth()->userId,
            'ADMIN_CREATED',
            'ADMIN_USER',
            $newId,
            null,
            null,
            $request->clientIp
        );

        return Response::created([
            'success' => true,
            'id' => $newId,
            'temporary_password' => $tempPassword,
            'must_change_password' => true,
        ]);
    }

    public function toggleAdminStatus(Request $request): Response
    {
        $targetId = self::positiveIntParam($request, 'id');
        $active = (bool)$request->body()['is_active'];
        $this->auth->setAdminActiveStatus($request->auth(), $targetId, $active, $request->clientIp);
        return Response::ok(['success' => true]);
    }

    public function toggleEmployeeStatus(Request $request): Response
    {
        $targetId = self::positiveIntParam($request, 'id');
        $active = (bool)$request->body()['is_active'];
        $this->auth->setEmployeeActiveStatus($request->auth(), $targetId, $active, $request->clientIp);
        return Response::ok(['success' => true]);
    }

    private function buildSalaryResponse(int $employeeId, Request $request): Response
    {
        $monthParam = $request->query['month'] ?? (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('Y-m');
        if (!is_string($monthParam) || preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $monthParam) !== 1) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid month query parameter.', [
                'month' => 'Month must follow YYYY-MM format.',
            ]);
        }

        $report = $this->payrollService
            ? $this->payrollService->calculateEmployeeMonth($employeeId, $monthParam)
            : $this->repo->getSalaryReport($employeeId, $monthParam);
        if (!$report) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        return Response::ok($report);
    }

    public static function positiveIntParam(Request $request, string $name): int
    {
        $raw = $request->routeParams[$name] ?? '';
        $val = filter_var($raw, FILTER_VALIDATE_INT);
        if ($val === false || $val < 1) {
            throw new ApiException(422, 'VALIDATION_ERROR', "Invalid route parameter '{$name}'.", [
                $name => 'Must be a positive integer.',
            ]);
        }
        return (int)$val;
    }

    /**
     * @param array<string, mixed> $body
     */
    private static function assertValidSecurityFormItems(array $body): void
    {
        $fields = [];
        $checkItemList = static function (array $items, string $prefix) use (&$fields): void {
            foreach ($items as $idx => $item) {
                if (!is_array($item)) {
                    $fields["{$prefix}.{$idx}"] = 'Item must be an object.';
                    continue;
                }
                foreach ($item as $k => $_) {
                    if (!in_array($k, ['equipment_id', 'quantity'], true)) {
                        $fields["{$prefix}.{$idx}.{$k}"] = 'Unknown field is not allowed.';
                    }
                }
                if (!isset($item['equipment_id']) || !is_int($item['equipment_id']) || $item['equipment_id'] < 1) {
                    $fields["{$prefix}.{$idx}.equipment_id"] = 'Must be an integer >= 1.';
                }
                if (!isset($item['quantity']) || !is_int($item['quantity']) || $item['quantity'] < 0 || $item['quantity'] > 9999) {
                    $fields["{$prefix}.{$idx}.quantity"] = 'Must be an integer between 0 and 9999.';
                }
            }
        };

        if (isset($body['sections']) && is_array($body['sections'])) {
            foreach ($body['sections'] as $secName => $items) {
                if (!is_array($items)) {
                    $fields["sections.{$secName}"] = 'Must be an array.';
                    continue;
                }
                $checkItemList($items, "sections.{$secName}");
            }
        }
        foreach (['requirements', 'installations'] as $key) {
            if (isset($body[$key]) && is_array($body[$key])) {
                $checkItemList($body[$key], $key);
            }
        }

        if ($fields !== []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid security form items.', $fields);
        }
    }
}
