import { z } from 'zod';

export const registerSchema = z.object({
  username: z.string().min(3, 'Le pseudo doit faire au moins 3 caractères').max(20, 'Maximum 20 caractères'),
  email: z.string().email('Email invalide'),
  password: z.string().min(8, 'Le mot de passe doit faire au moins 8 caractères')
});

export const loginSchema = z.object({
  email: z.string().email('Email invalide'),
  password: z.string().min(8, 'Mot de passe invalide')
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
