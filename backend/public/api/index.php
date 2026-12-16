<?php

declare(strict_types=1);

require_once 'db.php';

use App\Auth\AuthService;
use App\Http\ApiException;
use App\Security\HttpSecurity;
use App\Security\PasswordHasher;

HttpSecurity::emitSecurityHeaders(true);
HttpSecurity::enforceCors();

require_once 'auth.php';
require_once 'attendance_helper.php';
require_once 'mail_helper.php';

header('Content-Type: application/json');

$requestUri = $_SERVER['REQUEST_URI'] ?? '';
$path = parse_url($requestUri, PHP_URL_PATH) ?: '';
$route = '';
if (preg_match('/\/api\/(.*)$/', $path, $matches)) {
    $route = $matches[1];
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// Enforce CSRF protection on all state-changing cookie-session requests
HttpSecurity::enforceCsrfOnCookieSession();

$clientIp = HttpSecurity::clientIp();
$legacyMailer = static function (string $toEmail, string $name, string $otp): void {
    $htmlContent = buildCronsOtpEmailHtml([
        'otp' => $otp,
        'recipient_name' => $name,
        'recipient_email' => $toEmail,
        'purpose' => 'login',
        'support_email' => 'contact@crons.online',
    ]);
    $textContent = "Hello {$name},\n\nYour Crons Invoice login OTP code is: {$otp}\n\nThis code expires in 10 minutes. Never share it with anyone.\nSupport: contact@crons.online";

    $mailResult = sendResendEmail($toEmail, 'Crons Invoice - Login OTP', $htmlContent, $textContent);
    if (empty($mailResult['success'])) {
        error_log('Legacy OTP email dispatch failed: HTTP ' . ($mailResult['http_code'] ?? 0));
    }
};
$authService = new AuthService($pdo, null, $legacyMailer);

if ($route === 'csrf-token' && $method === 'GET') {
    echo json_encode(['csrf_token' => HttpSecurity::ensureCsrfToken()]);
    exit;
}

// Legacy /login preserved via unified AuthService (uses per-platform admin_sessions)
if ($route === 'login' && $method === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true) ?: [];
    $username = trim((string)($data['username'] ?? ''));
    $password = (string)($data['password'] ?? '');
    $role = (string)($data['role'] ?? 'employee');

    if ($role === 'employee') {
        http_response_code(400);
        echo json_encode(['error' => 'Employees must use passwordless OTP login.']);
        exit;
    }

    try {
        $result = $authService->loginAdmin($username, $password, 'web', null, null, $clientIp, true);
        echo json_encode([
            'success' => true,
            'role' => 'admin',
            'is_super_admin' => $result['is_super_admin'] ? 1 : 0,
            'must_change_password' => (bool)$result['must_change_password'],
            'csrf_token' => $result['csrf_token'] ?? '',
        ]);
    } catch (ApiException $e) {
        foreach ($e->headers as $hName => $hVal) {
            header("{$hName}: {$hVal}");
        }
        http_response_code($e->statusCode);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit;
}

if ($route === 'logout' && $method === 'POST') {
    $ctx = cronsLegacyAuthContext();
    $authService->logout($ctx);
    cronsDestroySession();
    echo json_encode(['success' => true]);
    exit;
}

if ($route === 'send-login-otp' && $method === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true) ?: [];
    $email = strtolower(trim((string)($data['email'] ?? '')));

    if ($email === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Email is required']);
        exit;
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid email format']);
        exit;
    }

    try {
        echo json_encode($authService->requestEmployeeOtp($email, $clientIp));
    } catch (ApiException $e) {
        foreach ($e->headers as $hName => $hVal) {
            header("{$hName}: {$hVal}");
        }
        http_response_code($e->statusCode);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit;
}

if ($route === 'verify-login-otp' && $method === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true) ?: [];
    $email = strtolower(trim((string)($data['email'] ?? '')));
    $otp = trim((string)($data['otp'] ?? ''));

    if ($email === '' || $otp === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Email and verification code are required.']);
        exit;
    }

    try {
        $result = $authService->verifyEmployeeOtp($email, $otp, 'web', null, null, $clientIp, true);
        echo json_encode([
            'success' => true,
            'message' => 'Login successful!',
            'role' => 'employee',
            'csrf_token' => $result['csrf_token'] ?? '',
        ]);
    } catch (ApiException $e) {
        foreach ($e->headers as $hName => $hVal) {
            header("{$hName}: {$hVal}");
        }
        http_response_code($e->statusCode);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit;
}

if ($route === 'resend-email-otp' && $method === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true) ?: [];
    $email = strtolower(trim((string)($data['email'] ?? '')));

    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        http_response_code(400);
        echo json_encode(['error' => 'Valid email is required']);
        exit;
    }

    try {
        $res = $authService->requestEmployeeOtp($email, $clientIp);
        echo json_encode(['success' => true, 'message' => $res['message']]);
    } catch (ApiException $e) {
        foreach ($e->headers as $hName => $hVal) {
            header("{$hName}: {$hVal}");
        }
        http_response_code($e->statusCode);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit;
}

if ($route === 'check-auth' && $method === 'GET') {
    checkAuth(true);
    echo json_encode([
        'authenticated' => true,
        'role' => $_SESSION['role'] ?? 'employee',
        'is_super_admin' => $_SESSION['is_super_admin'] ?? 0,
        'must_change_password' => !empty($_SESSION['must_change_password']),
        'csrf_token' => HttpSecurity::ensureCsrfToken(),
    ]);
    exit;
}

if ($route === 'admin/change-password' && $method === 'POST') {
    checkAdminAuth(true);
    $data = json_decode(file_get_contents('php://input'), true) ?: [];
    $currentPassword = (string)($data['current_password'] ?? '');
    $newPassword = (string)($data['new_password'] ?? '');

    if ($currentPassword === '' || $newPassword === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Current password and new password are required.']);
        exit;
    }
    if (strlen($newPassword) < 10) {
        http_response_code(400);
        echo json_encode(['error' => 'New password must be at least 10 characters long.']);
        exit;
    }

    try {
        $res = $authService->changeAdminPassword(cronsLegacyAuthContext(), $currentPassword, $newPassword);
        echo json_encode($res);
    } catch (ApiException $e) {
        http_response_code($e->statusCode);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit;
}

checkAuth();

if ($route === 'admin/update-credentials' && $method === 'POST') {
    checkAdminAuth();
    $data = json_decode(file_get_contents('php://input'), true) ?: [];
    $new_username = trim((string)($data['username'] ?? ''));
    $new_password = (string)($data['password'] ?? '');
    $current_password = (string)($data['current_password'] ?? '');

    if ($new_username === '' && $new_password === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Nothing to update']);
        exit;
    }

    if ($new_password !== '' && strlen($new_password) < 10) {
        http_response_code(400);
        echo json_encode(['error' => 'New password must be at least 10 characters long.']);
        exit;
    }

    try {
        if ($new_password !== '') {
            if ($current_password !== '') {
                $curStmt = $pdo->prepare('SELECT password_hash FROM admin_users WHERE id = ?');
                $curStmt->execute([$_SESSION['user_id']]);
                $stored = $curStmt->fetchColumn();
                if (!$stored || !PasswordHasher::verify($current_password, (string)$stored)) {
                    http_response_code(400);
                    echo json_encode(['error' => 'Current password is incorrect.']);
                    exit;
                }
            }
            $hash = PasswordHasher::hash($new_password);
            $nowUtc = gmdate('Y-m-d H:i:s');
            if ($new_username !== '') {
                $stmt = $pdo->prepare('UPDATE admin_users SET username = ?, password_hash = ?, must_change_password = 0, password_updated_at = ? WHERE id = ?');
                $stmt->execute([$new_username, $hash, $nowUtc, $_SESSION['user_id']]);
            } else {
                $stmt = $pdo->prepare('UPDATE admin_users SET password_hash = ?, must_change_password = 0, password_updated_at = ? WHERE id = ?');
                $stmt->execute([$hash, $nowUtc, $_SESSION['user_id']]);
            }
        } else {
            $stmt = $pdo->prepare('UPDATE admin_users SET username = ? WHERE id = ?');
            $stmt->execute([$new_username, $_SESSION['user_id']]);
        }
        echo json_encode(['success' => true, 'message' => 'Credentials updated successfully. You will need to use these next time you login.']);
    } catch (PDOException $e) {
        error_log('admin/update-credentials DB error: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['error' => 'Failed to update credentials.']);
    }
    exit;
}

// --- INVOICES ---
if ($route === 'next-invoice-no' && $method === 'GET') {
    $currentMonth = (int)date('m');
    $currentYear = (int)date('Y');
    
    if ($currentMonth >= 4) {
        $finYearStart = $currentYear;
        $finYearEnd = $currentYear + 1;
    } else {
        $finYearStart = $currentYear - 1;
        $finYearEnd = $currentYear;
    }
    
    // Format: 2026-2027
    $prefix = $finYearStart . "-" . $finYearEnd;
    
    // Generate a unique 12-character hexadecimal string
    $hex = strtoupper(bin2hex(random_bytes(6)));
    
    echo json_encode(["next_invoice_no" => $prefix . "-" . $hex]);
    exit;
}
if (preg_match('/^invoices$/', $route)) {
    if ($method === 'GET') {
        $stmt = $pdo->query("SELECT i.id, i.invoice_no, i.invoice_date, c.name as client_name, i.site_id, i.total_amount, i.status FROM invoices i LEFT JOIN clients c ON i.client_id = c.id ORDER BY i.created_at DESC");
        echo json_encode($stmt->fetchAll());
        exit;
    }
    if ($method === 'POST') {
        $data = json_decode(file_get_contents('php://input'), true);
        
        // Get Vendor ID
        $vStmt = $pdo->query("SELECT id FROM vendors LIMIT 1");
        $vendor = $vStmt->fetch();
        $vendor_id = $vendor ? $vendor['id'] : null;

        // Get or Create Client ID
        $cStmt = $pdo->prepare("SELECT id FROM clients WHERE name = ?");
        $cStmt->execute([$data['client_name']]);
        $client = $cStmt->fetch();
        if ($client) {
            $client_id = $client['id'];
        } else {
            $cIns = $pdo->prepare("INSERT INTO clients (name, address) VALUES (?, ?)");
            $cIns->execute([$data['client_name'], $data['client_address']]);
            $client_id = $pdo->lastInsertId();
        }

        try {
            $pdo->beginTransaction();
            
            // Use frontend generated UUID invoice_no or generate one
            $final_invoice_no = isset($data['invoice_no']) && !empty($data['invoice_no']) ? $data['invoice_no'] : '';
            if (!$final_invoice_no) {
                $currentMonth = (int)date('m');
                $currentYear = (int)date('Y');
                $finYearStart = $currentMonth >= 4 ? $currentYear : $currentYear - 1;
                $finYearEnd = $finYearStart + 1;
                $prefix = $finYearStart . "-" . $finYearEnd;
                // Generate a unique 12-character hexadecimal string
                $hex = strtoupper(bin2hex(random_bytes(6)));
                $final_invoice_no = $prefix . "-" . $hex;
            }

            $ins = $pdo->prepare("INSERT INTO invoices (invoice_no, invoice_date, payment_terms, vendor_id, client_id, project_site_details, client_project, site_id, location, amount_in_words, total_amount, status, terms_conditions, signature_image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            $ins->execute([
                $final_invoice_no, $data['invoice_date'], $data['payment_terms'], $vendor_id, $client_id,
                $data['project_site_details'], $data['client_project'], $data['site_id'], $data['location'],
                $data['amount_in_words'], $data['total_amount'], $data['status'], $data['terms_conditions'], $data['signature_image'] ?? null
            ]);
            $invoice_id = $pdo->lastInsertId();

            $insItem = $pdo->prepare("INSERT INTO invoice_items (invoice_id, sr_no, project_site_details, client_project, site_id, location, description, qty, rate, amount) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            foreach ($data['items'] as $item) {
                $insItem->execute([
                    $invoice_id, $item['sr_no'], 
                    $item['project_site_details'] ?? '', $item['client_project'] ?? '', 
                    $item['site_id'] ?? '', $item['location'] ?? '', 
                    $item['description'], $item['qty'], $item['rate'], $item['amount']
                ]);
            }
            $pdo->commit();
            echo json_encode(["success" => true, "id" => $invoice_id]);
        } catch (Exception $e) {
            $pdo->rollBack();
            http_response_code(500);
            echo json_encode(["error" => $e->getMessage()]);
        }
        exit;
    }
}

if (preg_match('/^invoices\/(\d+)$/', $route, $matches)) {
    $id = $matches[1];
    if ($method === 'GET') {
        $stmt = $pdo->prepare("SELECT i.*, c.name as client_name, c.address as client_address FROM invoices i LEFT JOIN clients c ON i.client_id = c.id WHERE i.id = ?");
        $stmt->execute([$id]);
        $invoice = $stmt->fetch();
        if ($invoice) {
            $stmtItems = $pdo->prepare("SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sr_no ASC");
            $stmtItems->execute([$id]);
            $invoice['items'] = $stmtItems->fetchAll();
            echo json_encode($invoice);
        } else {
            http_response_code(404);
            echo json_encode(["error" => "Not found"]);
        }
        exit;
    }
    if ($method === 'PUT') {
        $data = json_decode(file_get_contents('php://input'), true);
        
        $cStmt = $pdo->prepare("SELECT id FROM clients WHERE name = ?");
        $cStmt->execute([$data['client_name']]);
        $client = $cStmt->fetch();
        if ($client) {
            $client_id = $client['id'];
            $cUpd = $pdo->prepare("UPDATE clients SET address = ? WHERE id = ?");
            $cUpd->execute([$data['client_address'], $client_id]);
        } else {
            $cIns = $pdo->prepare("INSERT INTO clients (name, address) VALUES (?, ?)");
            $cIns->execute([$data['client_name'], $data['client_address']]);
            $client_id = $pdo->lastInsertId();
        }

        try {
            $pdo->beginTransaction();
            $upd = $pdo->prepare("UPDATE invoices SET invoice_no=?, invoice_date=?, payment_terms=?, client_id=?, project_site_details=?, client_project=?, site_id=?, location=?, amount_in_words=?, total_amount=?, status=?, terms_conditions=?, signature_image=? WHERE id=?");
            $upd->execute([
                $data['invoice_no'], $data['invoice_date'], $data['payment_terms'], $client_id,
                $data['project_site_details'], $data['client_project'], $data['site_id'], $data['location'],
                $data['amount_in_words'], $data['total_amount'], $data['status'], $data['terms_conditions'], $data['signature_image'] ?? null, $id
            ]);

            $pdo->prepare("DELETE FROM invoice_items WHERE invoice_id = ?")->execute([$id]);
            $insItem = $pdo->prepare("INSERT INTO invoice_items (invoice_id, sr_no, project_site_details, client_project, site_id, location, description, qty, rate, amount) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            foreach ($data['items'] as $item) {
                $insItem->execute([
                    $id, $item['sr_no'], 
                    $item['project_site_details'] ?? '', $item['client_project'] ?? '', 
                    $item['site_id'] ?? '', $item['location'] ?? '', 
                    $item['description'], $item['qty'], $item['rate'], $item['amount']
                ]);
            }
            $pdo->commit();
            echo json_encode(["success" => true]);
        } catch (Exception $e) {
            $pdo->rollBack();
            http_response_code(500);
            echo json_encode(["error" => $e->getMessage()]);
        }
        exit;
    }
    if ($method === 'DELETE') {
        $stmt = $pdo->prepare("DELETE FROM invoices WHERE id = ?");
        $stmt->execute([$id]);
        echo json_encode(["success" => true]);
        exit;
    }
}

if (preg_match('/^invoices\/(\d+)\/status$/', $route, $matches)) {
    $id = $matches[1];
    if ($method === 'PUT') {
        $data = json_decode(file_get_contents('php://input'), true);
        $stmt = $pdo->prepare("UPDATE invoices SET status = ? WHERE id = ?");
        $stmt->execute([$data['status'], $id]);
        echo json_encode(["success" => true]);
        exit;
    }
}

if (preg_match('/^invoices\/(\d+)\/(excel|pdf)$/', $route, $matches)) {
    $id = $matches[1];
    $format = $matches[2];
    if ($method === 'GET') {
        require_once 'export.php';
        if ($format === 'pdf') {
            generatePdfDirect($id, $pdo);
        } else {
            generateExcel($id, $pdo, $format);
        }
        exit;
    }
}

if (preg_match('/^vendors(\/default)?$/', $route)) {
    if ($method === 'GET') {
        $stmt = $pdo->query("SELECT * FROM vendors LIMIT 1");
        $vendor = $stmt->fetch();
        echo json_encode($vendor ?: []);
        exit;
    }
    if ($method === 'POST') {
        try {
            $data = json_decode(file_get_contents('php://input'), true);
            $stmt = $pdo->query("SELECT id FROM vendors LIMIT 1");
            $existing = $stmt->fetch();
            
            $name = $data['name'] ?? null;
            $address = $data['address'] ?? null;
            $email = $data['email'] ?? null;
            $pan_no = $data['pan_no'] ?? null;
            $bank_holder_name = $data['bank_holder_name'] ?? null;
            $bank_name = $data['bank_name'] ?? null;
            $account_no = $data['account_no'] ?? null;
            $ifsc_code = $data['ifsc_code'] ?? null;
            $bank_address = $data['bank_address'] ?? null;
            $signature_image = $data['signature_image'] ?? null;

            if ($existing) {
                $update = $pdo->prepare("UPDATE vendors SET name=?, address=?, email=?, pan_no=?, bank_holder_name=?, bank_name=?, account_no=?, ifsc_code=?, bank_address=?, signature_image=? WHERE id=?");
                $update->execute([$name, $address, $email, $pan_no, $bank_holder_name, $bank_name, $account_no, $ifsc_code, $bank_address, $signature_image, $existing['id']]);
            } else {
                $insert = $pdo->prepare("INSERT INTO vendors (name, address, email, pan_no, bank_holder_name, bank_name, account_no, ifsc_code, bank_address, signature_image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                $insert->execute([$name, $address, $email, $pan_no, $bank_holder_name, $bank_name, $account_no, $ifsc_code, $bank_address, $signature_image]);
            }
            echo json_encode(["success" => true]);
        } catch (Exception $e) {
            http_response_code(500);
            echo json_encode(["error" => $e->getMessage()]);
        }
        exit;
    }
}

require_once 'attendance_routes.php';
require_once 'expense_routes.php';
require_once 'security_routes.php';
require_once 'superadmin_routes.php';

http_response_code(404);
echo json_encode(["error" => "Endpoint not found"]);
?>
