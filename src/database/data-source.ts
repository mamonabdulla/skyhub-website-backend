import 'dotenv/config';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

function requiredEnvironmentVariable(name: string): string {
  const value = process.env[name];

  if (!value || !value.trim()) {
    throw new Error(`${name} is required for TypeORM migrations`);
  }

  return value;
}

const port = Number(
  requiredEnvironmentVariable('DATABASE_PORT'),
);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('DATABASE_PORT must be a valid port number');
}

const databaseSSL = process.env.DATABASE_SSL || 'false';

if (!['true', 'false'].includes(databaseSSL)) {
  throw new Error('DATABASE_SSL must be true or false');
}

// CLI-only DataSource.
export default new DataSource({
  type: 'postgres',

  host: requiredEnvironmentVariable('DATABASE_HOST'),

  port,

  username: requiredEnvironmentVariable('DATABASE_USER'),

  password: requiredEnvironmentVariable('DATABASE_PASSWORD'),

  database: requiredEnvironmentVariable('DATABASE_NAME'),

  // CONFIGURABLE DATABASE SSL
  ssl:
    databaseSSL === 'true'
      ? {
          rejectUnauthorized: true,
        }
      : false,

  // Include all module entities.
  entities: [
    join(__dirname, '../modules/**/entities/*.entity.{ts,js}'),
  ],

  migrations: [
    join(__dirname, 'migrations/*.{ts,js}'),
  ],

  migrationsTableName: 'migrations',

  // Never automatically mutate database schemas.
  synchronize: false,

  migrationsRun: false,
});