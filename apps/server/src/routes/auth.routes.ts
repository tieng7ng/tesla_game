import { Router } from 'express';
import { registerUser, loginUser, refreshToken } from '../controllers/auth.controller.js';
import { requireAuth } from '../middlewares/auth.js';

const router: Router = Router();

router.post('/register', registerUser);
router.post('/login', loginUser);
router.post('/refresh', refreshToken);

// Route protégée d'exemple pour valider le guard JWT
router.get('/me', requireAuth, (req: any, res) => {
  res.json({ user: req.user });
});

export default router;
