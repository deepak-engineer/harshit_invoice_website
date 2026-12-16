<?php
// Expense Routes
// Expects variables $route, $method, $pdo from index.php
// Schema is managed via numbered SQL migrations in backend/migrations/.

if (preg_match('/^expenses$/', $route)) {
    if ($method === 'GET') {
        checkAdminAuth();
        // Fetch all expenses with employee, team, and site/state info
        $stmt = $pdo->query("SELECT e.*, emp.name as emp_name, emp.emp_id as emp_code
                             FROM expenses e 
                             JOIN employees emp ON e.emp_id = emp.id 
                             ORDER BY e.created_at DESC");
        echo json_encode($stmt->fetchAll());
        exit;
    }
}

if (preg_match('/^my-expenses$/', $route)) {
    if ($method === 'GET') {
        checkEmployeeAuth();
        $emp_id = $_SESSION['user_id'];
        $stmt = $pdo->prepare("SELECT e.* 
                               FROM expenses e 
                               WHERE e.emp_id = ? 
                               ORDER BY e.created_at DESC");
        $stmt->execute([$emp_id]);
        echo json_encode($stmt->fetchAll());
        exit;
    }
    if ($method === 'POST') {
        checkEmployeeAuth();
        $emp_id = $_SESSION['user_id'];
        $data = json_decode(file_get_contents('php://input'), true);
        
        $category = $data['category'] ?? 'Other';
        $amount = $data['amount'] ?? 0;
        $description = $data['description'] ?? '';
        $date = $data['expense_date'] ?? date('Y-m-d');
        $photo = $data['receipt_photo'] ?? null;
        
        // Get employee current site/state
        $stmt = $pdo->prepare("SELECT site_id, state FROM employees WHERE id = ?");
        $stmt->execute([$emp_id]);
        $emp = $stmt->fetch();
        $state = $emp ? $emp['state'] : null;

        $photo_filename = null;
        if (!empty($photo) && strpos($photo, 'data:image') === 0) {
            $photo_filename = processBase64Image($photo, '../uploads/expenses/');
        }

        $ins = $pdo->prepare("INSERT INTO expenses (emp_id, state, category, amount, description, receipt_photo, expense_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')");
        $ins->execute([$emp_id, $state, $category, $amount, $description, $photo_filename, $date]);
        
        echo json_encode(["success" => true, "message" => "Expense submitted successfully!"]);
        exit;
    }
}

if (preg_match('/^expenses\/(\d+)\/status$/', $route, $matches)) {
    if ($method === 'PUT') {
        checkAdminAuth();
        $id = $matches[1];
        $data = json_decode(file_get_contents('php://input'), true);
        $status = $data['status'] ?? 'PENDING';
        
        $upd = $pdo->prepare("UPDATE expenses SET status = ? WHERE id = ?");
        $upd->execute([$status, $id]);
        echo json_encode(["success" => true]);
        exit;
    }
}

if (preg_match('/^expenses\/(\d+)$/', $route, $matches)) {
    checkAdminAuth();
    if ($method === 'DELETE') {
        $id = $matches[1];
        
        $stmt = $pdo->prepare("SELECT receipt_photo FROM expenses WHERE id = ?");
        $stmt->execute([$id]);
        $exp = $stmt->fetch();
        
        if ($exp && $exp['receipt_photo']) {
            $path = '../uploads/expenses/' . $exp['receipt_photo'];
            if (file_exists($path)) {
                unlink($path);
            }
        }

        $stmt = $pdo->prepare("DELETE FROM expenses WHERE id = ?");
        $stmt->execute([$id]);
        
        echo json_encode(["success" => true]);
        exit;
    }
}
?>
