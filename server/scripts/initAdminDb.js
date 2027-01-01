import pool from "../config/db.js";
import { getAdminEmails } from "../config/adminConfig.js";
import { DEFAULT_OFFERS_CONFIG } from "../services/offersService.js";

export async function ensureAdminSchema() {
  try {
    // 1. Ensure is_admin and OAuth columns on users
    await pool.query(`
      ALTER TABLE users 
      ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT false,
      ADD COLUMN IF NOT EXISTS google_id VARCHAR(255),
      ADD COLUMN IF NOT EXISTS avatar_url TEXT,
      ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(50) DEFAULT 'email';
    `);

    // Safely attempt to allow null passwords for OAuth users if constrained
    try {
      await pool.query(`ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;`);
    } catch {
      // Ignore if already nullable or permission restricted
    }

    // 2. Ensure courier_name and tracking_number on orders
    await pool.query(`
      ALTER TABLE orders 
      ADD COLUMN IF NOT EXISTS courier_name VARCHAR(100),
      ADD COLUMN IF NOT EXISTS tracking_number VARCHAR(100),
      ADD COLUMN IF NOT EXISTS payment_status VARCHAR(50) DEFAULT 'Pending',
      ADD COLUMN IF NOT EXISTS checkout_key TEXT,
      ADD COLUMN IF NOT EXISTS payment_mode VARCHAR(10),
      ADD COLUMN IF NOT EXISTS payment_checked_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS payment_check_after TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS payment_check_error TEXT,
      ADD COLUMN IF NOT EXISTS refunded_amount NUMERIC(10,2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS payment_hold_until TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(100),
      ADD COLUMN IF NOT EXISTS razorpay_payment_id VARCHAR(100),
      ADD COLUMN IF NOT EXISTS cashfree_order_id VARCHAR(100),
      ADD COLUMN IF NOT EXISTS cashfree_payment_id VARCHAR(100),
      ADD COLUMN IF NOT EXISTS payment_session_id TEXT,
      ADD COLUMN IF NOT EXISTS payment_gateway VARCHAR(30),
      ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS refund_status VARCHAR(50) DEFAULT 'None',
      ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
      ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS confirmation_email_sent BOOLEAN DEFAULT false,
      ADD COLUMN IF NOT EXISTS confirmation_email_sent_at TIMESTAMP WITH TIME ZONE,
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS order_timeline (
        id SERIAL PRIMARY KEY,
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        event_type VARCHAR(60) NOT NULL,
        title VARCHAR(150) NOT NULL,
        description TEXT,
        actor_type VARCHAR(30) DEFAULT 'system',
        actor_id INTEGER,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_order_timeline_order_created
        ON order_timeline (order_id, created_at ASC, id ASC);

      CREATE TABLE IF NOT EXISTS order_email_logs (
        id SERIAL PRIMARY KEY,
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        event_key VARCHAR(120) NOT NULL,
        notification_type VARCHAR(60) NOT NULL,
        recipient VARCHAR(255) NOT NULL,
        subject TEXT NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        provider_message_id VARCHAR(255),
        error_message TEXT,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (order_id, event_key)
      );
      CREATE INDEX IF NOT EXISTS idx_order_email_logs_order
        ON order_email_logs (order_id, created_at DESC);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_orders_cashfree_order_id
      ON orders (cashfree_order_id)
      WHERE cashfree_order_id IS NOT NULL;
    `);

    // Allow multiple reviews from the same user for the same product
    await pool.query(`
      DO $$
      DECLARE
        r RECORD;
      BEGIN
        IF to_regclass('public.product_reviews') IS NOT NULL THEN
          FOR r IN
            SELECT conname
            FROM pg_constraint
            WHERE conrelid = 'public.product_reviews'::regclass
              AND contype = 'u'
          LOOP
            EXECUTE format('ALTER TABLE public.product_reviews DROP CONSTRAINT IF EXISTS %I', r.conname);
          END LOOP;

          FOR r IN
            SELECT indexname
            FROM pg_indexes
            WHERE schemaname = 'public'
              AND tablename = 'product_reviews'
              AND indexdef ILIKE '%UNIQUE%'
              AND indexdef ILIKE '%product_id%'
              AND indexdef ILIKE '%user_id%'
          LOOP
            EXECUTE format('DROP INDEX IF EXISTS public.%I', r.indexname);
          END LOOP;

          CREATE INDEX IF NOT EXISTS idx_product_reviews_product_user
            ON public.product_reviews (product_id, user_id);
        END IF;
      END $$;
    `);

    await pool.query(`ALTER TABLE order_items ADD COLUMN IF NOT EXISTS variant_id INTEGER;
      CREATE INDEX IF NOT EXISTS idx_order_items_holds ON order_items(variant_id) WHERE variant_id IS NOT NULL;
    `);

    // 3. Ensure stock, variant_type, decimal size_ml on product_variants & order_items
    await pool.query(`
      ALTER TABLE product_variants 
      ADD COLUMN IF NOT EXISTS stock INTEGER DEFAULT 50,
      ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT true,
      ADD COLUMN IF NOT EXISTS variant_type VARCHAR(30) NOT NULL DEFAULT 'sample';
    `);

    await pool.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'product_variants'
            AND column_name = 'size_ml'
            AND data_type IN ('integer', 'smallint', 'bigint')
        ) THEN
          ALTER TABLE public.product_variants
            ALTER COLUMN size_ml TYPE NUMERIC(6,2) USING size_ml::numeric(6,2);
        END IF;

        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'product_variants_variant_type_check'
            AND conrelid = 'public.product_variants'::regclass
        ) THEN
          ALTER TABLE public.product_variants
            ADD CONSTRAINT product_variants_variant_type_check
            CHECK (variant_type IN ('official_sample', 'sample', 'travel_spray', 'full_bottle'));
        END IF;

        ALTER TABLE public.product_variants
          DROP CONSTRAINT IF EXISTS product_variants_product_id_size_ml_key;

        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'product_variants_product_id_type_size_key'
            AND conrelid = 'public.product_variants'::regclass
        ) THEN
          ALTER TABLE public.product_variants
            ADD CONSTRAINT product_variants_product_id_type_size_key
            UNIQUE (product_id, variant_type, size_ml);
        END IF;
      END $$;
    `);

    await pool.query(`
      ALTER TABLE order_items
      ADD COLUMN IF NOT EXISTS variant_type VARCHAR(30) DEFAULT 'sample';
    `);

    await pool.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'order_items'
            AND column_name = 'size_ml'
            AND data_type IN ('integer', 'smallint', 'bigint')
        ) THEN
          ALTER TABLE public.order_items
            ALTER COLUMN size_ml TYPE NUMERIC(6,2) USING size_ml::numeric(6,2);
        END IF;
      END $$;
    `);

    await pool.query(`
      ALTER TABLE products
      ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS archived_at TIMESTAMP WITH TIME ZONE,
      ADD COLUMN IF NOT EXISTS is_placeholder BOOLEAN NOT NULL DEFAULT false;
      CREATE INDEX IF NOT EXISTS idx_products_is_archived ON products (is_archived);
      CREATE INDEX IF NOT EXISTS idx_products_is_placeholder ON products (is_placeholder) WHERE is_placeholder = true;
    `);

    // 3b. Ensure Discovery Sets tables and order_items columns exist
    await pool.query(`
      CREATE TABLE IF NOT EXISTS discovery_sets (
        id SERIAL PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        slug VARCHAR(160) UNIQUE NOT NULL,
        description TEXT,
        cover_image TEXT,
        selection_type VARCHAR(30) NOT NULL DEFAULT 'multiple'
          CHECK (selection_type IN ('fixed', 'choose_any', 'all', 'multiple')),
        allowed_quantities JSONB NOT NULL DEFAULT '[]'::jsonb,
        pricing_configuration JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_active BOOLEAN NOT NULL DEFAULT true,
        display_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_discovery_sets_slug ON discovery_sets (slug);
      CREATE INDEX IF NOT EXISTS idx_discovery_sets_active_order ON discovery_sets (is_active, display_order, id);

      CREATE TABLE IF NOT EXISTS discovery_set_products (
        id SERIAL PRIMARY KEY,
        discovery_set_id INTEGER NOT NULL REFERENCES discovery_sets(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        display_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (discovery_set_id, product_id)
      );
      CREATE INDEX IF NOT EXISTS idx_discovery_set_products_set_order
        ON discovery_set_products (discovery_set_id, display_order, id);

      ALTER TABLE order_items
        ADD COLUMN IF NOT EXISTS item_type VARCHAR(30) NOT NULL DEFAULT 'product',
        ADD COLUMN IF NOT EXISTS discovery_set_id INTEGER REFERENCES discovery_sets(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS selected_products JSONB,
        ADD COLUMN IF NOT EXISTS selected_size_ml NUMERIC(6,2),
        ADD COLUMN IF NOT EXISTS total_volume_ml NUMERIC(8,2);

      CREATE TABLE IF NOT EXISTS discovery_set_sizes (
        id SERIAL PRIMARY KEY,
        discovery_set_id INTEGER NOT NULL REFERENCES discovery_sets(id) ON DELETE CASCADE,
        volume_ml NUMERIC(6,2) NOT NULL CHECK (volume_ml > 0),
        label VARCHAR(40),
        is_active BOOLEAN NOT NULL DEFAULT true,
        display_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (discovery_set_id, volume_ml)
      );
      CREATE INDEX IF NOT EXISTS idx_discovery_set_sizes_set_order
        ON discovery_set_sizes (discovery_set_id, display_order, volume_ml);

      CREATE TABLE IF NOT EXISTS discovery_set_options (
        id SERIAL PRIMARY KEY,
        discovery_set_id INTEGER NOT NULL REFERENCES discovery_sets(id) ON DELETE CASCADE,
        option_key VARCHAR(40) NOT NULL,
        label VARCHAR(60) NOT NULL,
        required_count INTEGER CHECK (required_count IS NULL OR required_count > 0),
        is_all BOOLEAN NOT NULL DEFAULT false,
        is_active BOOLEAN NOT NULL DEFAULT true,
        display_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (discovery_set_id, option_key)
      );
      CREATE INDEX IF NOT EXISTS idx_discovery_set_options_set_order
        ON discovery_set_options (discovery_set_id, display_order, id);

      CREATE TABLE IF NOT EXISTS discovery_set_pricing (
        id SERIAL PRIMARY KEY,
        discovery_set_id INTEGER NOT NULL REFERENCES discovery_sets(id) ON DELETE CASCADE,
        option_id INTEGER NOT NULL REFERENCES discovery_set_options(id) ON DELETE CASCADE,
        size_id INTEGER NOT NULL REFERENCES discovery_set_sizes(id) ON DELETE CASCADE,
        price NUMERIC(10,2) NOT NULL CHECK (price > 0),
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (discovery_set_id, option_id, size_id)
      );
      CREATE INDEX IF NOT EXISTS idx_discovery_set_pricing_set
        ON discovery_set_pricing (discovery_set_id);
    `);

    // 4. Ensure fragrance_notes table exists
    await pool.query(`
      CREATE TABLE IF NOT EXISTS fragrance_notes (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        key VARCHAR(100) UNIQUE NOT NULL,
        image_url TEXT NOT NULL,
        source VARCHAR(50) DEFAULT 'auto',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_fragrance_notes_key ON fragrance_notes(key);
    `);

    // 4b. Ensure store_offers_config table exists & seed defaults once
    await pool.query(`
      CREATE TABLE IF NOT EXISTS store_offers_config (
        id INTEGER PRIMARY KEY DEFAULT 1,
        free_shipping_threshold INTEGER NOT NULL DEFAULT 499,
        standard_shipping_fee INTEGER NOT NULL DEFAULT 80,
        discount_active BOOLEAN NOT NULL DEFAULT true,
        discount_percent INTEGER NOT NULL DEFAULT 10,
        discount_min_subtotal INTEGER NOT NULL DEFAULT 999,
        banners JSONB NOT NULL DEFAULT '[]'::jsonb,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(
      `INSERT INTO store_offers_config
        (id, free_shipping_threshold, standard_shipping_fee, discount_active, discount_percent, discount_min_subtotal, banners)
       VALUES
        (1, $1, $2, $3, $4, $5, $6::jsonb)
       ON CONFLICT (id) DO NOTHING`,
      [
        DEFAULT_OFFERS_CONFIG.freeShippingThreshold,
        DEFAULT_OFFERS_CONFIG.standardShippingFee,
        DEFAULT_OFFERS_CONFIG.discountActive,
        DEFAULT_OFFERS_CONFIG.discountPercent,
        DEFAULT_OFFERS_CONFIG.discountMinSubtotal,
        JSON.stringify(DEFAULT_OFFERS_CONFIG.banners),
      ]
    );

    // 4c. Ensure promo_codes table and orders promo columns exist
    await pool.query(`
      CREATE TABLE IF NOT EXISTS promo_codes (
        id SERIAL PRIMARY KEY,
        code VARCHAR(40) UNIQUE NOT NULL,
        description TEXT DEFAULT '',
        discount_type VARCHAR(20) NOT NULL DEFAULT 'percent',
        discount_value INTEGER NOT NULL DEFAULT 5,
        max_discount_amount INTEGER,
        min_subtotal INTEGER NOT NULL DEFAULT 0,
        usage_limit INTEGER,
        used_count INTEGER NOT NULL DEFAULT 0,
        per_user_limit INTEGER,
        allow_stacking BOOLEAN NOT NULL DEFAULT true,
        is_active BOOLEAN NOT NULL DEFAULT true,
        expires_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_promo_codes_code ON promo_codes(UPPER(code));
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_code VARCHAR(40);
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0;
    `);

    // 4d. Ensure partial_bottles table & order_items.partial_bottle_id exist
    await pool.query(`
      CREATE TABLE IF NOT EXISTS partial_bottles (
        id SERIAL PRIMARY KEY,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        name VARCHAR(180) NOT NULL,
        brand VARCHAR(120) DEFAULT '',
        category VARCHAR(80) DEFAULT '',
        remaining_ml NUMERIC(8, 2) NOT NULL,
        total_ml NUMERIC(8, 2) NOT NULL DEFAULT 100,
        price NUMERIC(10, 2) NOT NULL,
        original_price NUMERIC(10, 2),
        stock INTEGER NOT NULL DEFAULT 1,
        box_included BOOLEAN NOT NULL DEFAULT false,
        batch_code VARCHAR(80) DEFAULT '',
        description TEXT DEFAULT '',
        image_url TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE partial_bottles
        ADD COLUMN IF NOT EXISTS product_id INTEGER REFERENCES products(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS idx_partial_bottles_active ON partial_bottles(is_active, stock);
      ALTER TABLE order_items ADD COLUMN IF NOT EXISTS partial_bottle_id INTEGER;
    `);

    // 5. Auto-promote emails configured in .env (ADMIN_EMAILS / ADMIN_EMAIL)
    const adminEmails = getAdminEmails();

    if (adminEmails.length > 0) {
      const updateRes = await pool.query(
        `UPDATE users SET is_admin = true WHERE LOWER(email) = ANY($1::text[]) RETURNING email`,
        [adminEmails]
      );
      if (updateRes.rows.length > 0) {
        console.log(`Auto-promoted ${updateRes.rows.length} administrator(s) from .env:`, updateRes.rows.map(r => r.email).join(", "));
      }
    }

    console.log("Admin schema columns verified successfully.");
  } catch (err) {
    console.error("Unable to prepare database columns:", err.message);
    throw err;
  }
}

export async function promoteToAdmin(email) {
  try {
    await ensureAdminSchema();
    const result = await pool.query(
      "UPDATE users SET is_admin = true WHERE LOWER(email) = LOWER($1) RETURNING id, full_name, email, is_admin",
      [email.trim()]
    );
    if (result.rows.length === 0) {
      console.log(`No user found with email: ${email}`);
      return null;
    }
    console.log(`User ${result.rows[0].email} (${result.rows[0].full_name}) is now an Administrator.`);
    return result.rows[0];
  } catch (err) {
    console.error("Failed to promote user to admin:", err.message);
  }
}

// If run directly
if (process.argv[1] && process.argv[1].endsWith("initAdminDb.js")) {
  const targetEmail = process.argv[2];
  if (targetEmail) {
    promoteToAdmin(targetEmail).then(() => pool.end());
  } else {
    ensureAdminSchema().then(() => pool.end());
  }
}

