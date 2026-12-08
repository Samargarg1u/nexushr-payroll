import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'payflow-dev-secret-change-in-prod';

export function signToken(employee) {
  return jwt.sign(
    {
      id: employee.id,
      email: employee.email,
      role: employee.role,
      employee_code: employee.employee_code,
    },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

export function createAuthMiddleware(db) {
  return function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      const user = db
        .prepare(
          `SELECT e.*, d.name AS department_name, d.code AS department_code
           FROM employees e
           LEFT JOIN departments d ON d.id = e.department_id
           WHERE e.id = ?`
        )
        .get(payload.id);

      if (!user || user.status === 'terminated') {
        return res.status(401).json({ error: 'Account is inactive or not found' });
      }
      delete user.password_hash;
      req.user = user;
      next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}

export function requireRole(...roles) {
  return function roleGuard(req, res, next) {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this action' });
    }
    next();
  };
}
