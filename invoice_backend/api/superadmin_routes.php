<?php
// c:\xampp\htdocs\harshit_invoice_website\invoice_backend\api\superadmin_routes.php

// Ensure this is only accessible by Super Admin
if (preg_match('/^superadmin\/(.*)$/', $route, $sa_matches)) {
    checkSuperAdminAuth();
    $sa_action = $sa_matches[1];

    // --- ADMIN MANAGEMENT ---

    // List all admins (never returns passwords or hashes)
    if ($sa_action === 'admins' && $method === 'GET') {
        $stmt = $pdo->query('SELECT id, username, is_super_admin, is_active, COALESCE(must_change_password, 0) AS must_change_password, created_at FROM admin_users ORDER BY id ASC');
        echo json_encode($stmt->fetchAll());
        exit;
    }

    // Create new admin with server-generated one-time temporary password (shown once)
    if ($sa_action === 'admins' && $method === 'POST') {
        $data = json_decode(file_get_contents('php://input'), true) ?: [];
        $username = trim((string)($data['username'] ?? ''));
        $is_super = isset($data['is_super_admin']) ? (int)$data['is_super_admin'] : 0;

        if ($username === '' || !preg_match('/^[a-zA-Z0-9._@-]{3,64}$/', $username)) {
            http_response_code(400);
            echo json_encode(['error' => 'Valid username (3-64 alphanumeric/._@- chars) is required.']);
            exit;
        }

        $chk = $pdo->prepare('SELECT id FROM admin_users WHERE username = ?');
        $chk->execute([$username]);
        if ($chk->fetch()) {
            http_response_code(409);
            echo json_encode(['error' => 'Username already exists']);
            exit;
        }

        $tempPassword = \App\Security\PasswordHasher::generateTemporaryPassword(16);
        $hash = \App\Security\PasswordHasher::hash($tempPassword);
        $stmt = $pdo->prepare('INSERT INTO admin_users (username, password_hash, is_super_admin, is_active, must_change_password) VALUES (?, ?, ?, 1, 1)');
        $stmt->execute([$username, $hash, $is_super]);
        $newId = (int)$pdo->lastInsertId();

        try {
            $log = $pdo->prepare('INSERT INTO audit_logs (admin_id, action, target_type, target_id) VALUES (?, ?, ?, ?)');
            $log->execute([$_SESSION['user_id'], 'ADMIN_CREATED', 'ADMIN_USER', $newId]);
        } catch (PDOException $e) {
            error_log('Audit log failed on ADMIN_CREATED: ' . $e->getMessage());
        }

        echo json_encode([
            'success' => true,
            'id' => $newId,
            'temporary_password' => $tempPassword,
            'must_change_password' => true,
        ]);
        exit;
    }

    // Toggle Admin status (blocking immediately revokes ALL web & mobile sessions)
    if (preg_match('/^admins\/(\d+)\/toggle$/', $sa_action, $m) && $method === 'PUT') {
        $id = (int)$m[1];
        $data = json_decode(file_get_contents('php://input'), true) ?: [];
        $active = !empty($data['is_active']);

        try {
            $saAuth = new \App\Auth\AuthService($pdo);
            $saAuth->setAdminActiveStatus(cronsLegacyAuthContext(), $id, $active, \App\Security\HttpSecurity::clientIp());
            echo json_encode(['success' => true]);
        } catch (\App\Http\ApiException $e) {
            http_response_code($e->statusCode);
            echo json_encode(['error' => $e->getMessage()]);
        }
        exit;
    }

    // Reset Admin password -> random one-time temp password + must_change_password = 1 + revoke sessions
    if ((preg_match('/^admins\/(\d+)\/(?:reset-)?password$/', $sa_action, $m)) && $method === 'PUT') {
        $id = (int)$m[1];
        $chk = $pdo->prepare('SELECT id FROM admin_users WHERE id = ?');
        $chk->execute([$id]);
        if (!$chk->fetch()) {
            http_response_code(404);
            echo json_encode(['error' => 'Admin account not found']);
            exit;
        }

        $tempPassword = \App\Security\PasswordHasher::generateTemporaryPassword(16);
        $hash = \App\Security\PasswordHasher::hash($tempPassword);
        $nowUtc = gmdate('Y-m-d H:i:s');

        $stmt = $pdo->prepare('UPDATE admin_users SET password_hash = ?, must_change_password = 1, password_updated_at = ? WHERE id = ?');
        $stmt->execute([$hash, $nowUtc, $id]);

        $sessionRepo = new \App\Auth\SessionRepository($pdo);
        $sessionRepo->revokeAllAdminSessions($id, 'SUPERADMIN_PASSWORD_RESET');
        $sessionRepo->recordAuditLog((int)$_SESSION['user_id'], 'ADMIN_PASSWORD_RESET', 'ADMIN_USER', $id, null, null, \App\Security\HttpSecurity::clientIp());

        echo json_encode([
            'success' => true,
            'temporary_password' => $tempPassword,
            'must_change_password' => true,
        ]);
        exit;
    }

    // --- EMPLOYEE MANAGEMENT ---
    // Employee password endpoints removed: employees authenticate via OTP only.

    // Toggle Employee status (Block/Unblock + immediately revoke all device sessions)
    if (preg_match('/^employees\/(\d+)\/toggle$/', $sa_action, $m) && $method === 'PUT') {
        $id = (int)$m[1];
        $data = json_decode(file_get_contents('php://input'), true) ?: [];
        $active = !empty($data['is_active']);

        try {
            $saAuth = new \App\Auth\AuthService($pdo);
            $saAuth->setEmployeeActiveStatus(cronsLegacyAuthContext(), $id, $active, \App\Security\HttpSecurity::clientIp());
            echo json_encode(['success' => true]);
        } catch (\App\Http\ApiException $e) {
            http_response_code($e->statusCode);
            echo json_encode(['error' => $e->getMessage()]);
        }
        exit;
    }
}
?>
