CREATE TYPE "public"."inventory_transaction_type" AS ENUM('opening', 'receive', 'adjustment', 'reserve', 'release', 'consume', 'return', 'waste', 'count');--> statement-breakpoint
CREATE TYPE "public"."stock_reservation_status" AS ENUM('active', 'released', 'consumed', 'expired');--> statement-breakpoint
CREATE TABLE "inventory_balances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"branch_product_id" uuid NOT NULL,
	"on_hand_qty" numeric(12, 3) DEFAULT '0.000' NOT NULL,
	"reserved_qty" numeric(12, 3) DEFAULT '0.000' NOT NULL,
	"low_stock_threshold" numeric(12, 3),
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_balances_branch_product_unique" UNIQUE("branch_product_id"),
	CONSTRAINT "inventory_balances_tenant_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "inventory_balances_on_hand_non_negative" CHECK ("inventory_balances"."on_hand_qty" >= 0),
	CONSTRAINT "inventory_balances_reserved_non_negative" CHECK ("inventory_balances"."reserved_qty" >= 0),
	CONSTRAINT "inventory_balances_reserved_lte_on_hand" CHECK ("inventory_balances"."reserved_qty" <= "inventory_balances"."on_hand_qty")
);
--> statement-breakpoint
CREATE TABLE "inventory_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"branch_product_id" uuid NOT NULL,
	"transaction_type" "inventory_transaction_type" NOT NULL,
	"quantity_delta" numeric(12, 3) NOT NULL,
	"reference_type" varchar(64),
	"reference_id" uuid,
	"actor_user_id" uuid,
	"idempotency_key" varchar(128),
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"branch_product_id" uuid NOT NULL,
	"order_id" uuid,
	"order_item_id" uuid,
	"quantity" numeric(12, 3) NOT NULL,
	"status" "stock_reservation_status" DEFAULT 'active' NOT NULL,
	"idempotency_key" varchar(128),
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_reservations_quantity_positive" CHECK ("stock_reservations"."quantity" > 0)
);
--> statement-breakpoint
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_tenant_branch_fk" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_tenant_branch_product_fk" FOREIGN KEY ("tenant_id","branch_product_id") REFERENCES "public"."branch_products"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_tenant_branch_fk" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_tenant_branch_product_fk" FOREIGN KEY ("tenant_id","branch_product_id") REFERENCES "public"."branch_products"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_tenant_branch_fk" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_tenant_branch_product_fk" FOREIGN KEY ("tenant_id","branch_product_id") REFERENCES "public"."branch_products"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_balances_tenant_branch_bp_idx" ON "inventory_balances" USING btree ("tenant_id","branch_id","branch_product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_transactions_tenant_idempotency_unique" ON "inventory_transactions" USING btree ("tenant_id","idempotency_key") WHERE "inventory_transactions"."idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "inventory_transactions_tenant_branch_bp_idx" ON "inventory_transactions" USING btree ("tenant_id","branch_id","branch_product_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_reservations_tenant_idempotency_unique" ON "stock_reservations" USING btree ("tenant_id","idempotency_key") WHERE "stock_reservations"."idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "stock_reservations_active_idx" ON "stock_reservations" USING btree ("tenant_id","branch_id","branch_product_id") WHERE "stock_reservations"."status" = 'active';