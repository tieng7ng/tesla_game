import express from 'express';
import { createServer } from 'http';
import { configureSecurityMiddlewares } from './middlewares/security.js';
import authRoutes from './routes/auth.routes.js';
import profileRoutes from './routes/profile.routes.js';
import { initializeSocket } from './socket/index.js';

const app = express();
const PORT = process.env.PORT || 3001;

// 1. Appliquer les middlewares globaux de sécurité (Helmet, Cors, RM)
configureSecurityMiddlewares(app);

// 2. Parser le JSON des requêtes entrantes
app.use(express.json());

// 3. Monter les routes REST
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);

// Route de santé
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'Tesla Game Server', websockets: 'enabled' });
});

// 4. Lier Http.Server et Socket.io
const httpServer = createServer(app);
initializeSocket(httpServer);

httpServer.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`🚀 Serveur démarré sur http://0.0.0.0:${PORT}`);
  console.log(`⚡️ WebSockets activés sur le port ${PORT}`);
  console.log(`📱 Accès réseau local : http://192.168.1.55:${PORT}`);
});
