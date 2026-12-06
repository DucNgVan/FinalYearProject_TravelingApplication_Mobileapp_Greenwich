/**
 * Migration: Add date_of_birth column and phone_number lookup index on public.users
 * Enables E.164 phone password reset lookup and profile date-of-birth persistence.
 */

exports.up = async function (knex) {
  await knex.raw(`
    ALTER TABLE public.users
      ADD COLUMN IF NOT EXISTS date_of_birth VARCHAR(20);
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_users_phone_number_active
      ON public.users (phone_number)
      WHERE phone_number IS NOT NULL AND deleted_at IS NULL;
  `);
};

exports.down = async function (knex) {
  await knex.raw(`DROP INDEX IF EXISTS public.idx_users_phone_number_active;`);
  await knex.raw(`ALTER TABLE public.users DROP COLUMN IF EXISTS date_of_birth;`);
};
