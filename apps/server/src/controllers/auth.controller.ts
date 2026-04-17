import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';
import { loginSchema, registerSchema } from '@tesla-game/shared';
import { generateTokens, verifyRefreshToken } from '../utils/jwt.js';

const prisma = new PrismaClient();

export const registerUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données invalides', details: parsed.error.issues });
      return;
    }

    const { email, username, password } = parsed.data;

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      res.status(409).json({ error: 'Cet email est déjà utilisé' });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        email,
        username,
        password: hashedPassword,
      }
    });

    res.status(201).json({ message: "Inscription réussie", userId: user.id });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Erreur serveur lors de l'inscription" });
  }
};

export const loginUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données invalides', details: parsed.error.issues });
      return;
    }

    const { email, password } = parsed.data;

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      res.status(401).json({ error: 'Identifiants invalides' });
      return;
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      res.status(401).json({ error: 'Identifiants invalides' });
      return;
    }

    const tokens = generateTokens({ userId: user.id, username: user.username });
    res.status(200).json(tokens);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Erreur serveur lors de la connexion" });
  }
};

export const refreshToken = async (req: Request, res: Response): Promise<void> => {
  try {
    const { refreshToken: token } = req.body as { refreshToken?: string };

    if (!token) {
      res.status(400).json({ error: 'Refresh token manquant' });
      return;
    }

    // Vérification du refresh token
    const decoded = verifyRefreshToken(token);

    // Récupération de l'utilisateur en base
    const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
    if (!user) {
      res.status(401).json({ error: 'Utilisateur introuvable' });
      return;
    }

    // Génération d'une nouvelle paire de tokens
    const tokens = generateTokens({ userId: user.id, username: user.username });
    res.status(200).json(tokens);
  } catch (error) {
    res.status(401).json({ error: 'Refresh token invalide ou expiré' });
  }
};
