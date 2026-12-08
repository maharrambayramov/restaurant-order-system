const DEV_SECRET = 'dev-only-secret-change-me';

export const config = {
  port: Number(process.env.PORT) || 4000,
  dbFile: process.env.DB_FILE || 'data/restaurant.db',
  jwtSecret: process.env.JWT_SECRET || DEV_SECRET,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin123',
  kitchenPassword: process.env.KITCHEN_PASSWORD || 'kitchen123',
};

if (process.env.NODE_ENV === 'production' && config.jwtSecret === DEV_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}
