CREATE TYPE "public"."pos_connection_type" AS ENUM('csv', 'api', 'webhook');--> statement-breakpoint
CREATE TYPE "public"."pos_connection_status" AS ENUM('configured', 'active', 'disabled', 'error');--> statement-breakpoint
CREATE TYPE "public"."pos_sync_job_type" AS ENUM('products_import', 'stock_import', 'order_export', 'reconciliation');--> statement-breakpoint
CREATE TYPE "public"."pos_sync_job_status" AS ENUM('queued', 'running', 'completed', 'failed', 'cancelled');--> statement-breakpoint
CREATE TABLE "pos_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid,
	"provider_name" varchar(80) NOT NULL,
	"connection_type" "pos_connection_type" NOT NULL,
	"encrypted_credentials" jsonb,
	"status" "pos_connection_status" DEFAULT 'configured' NOT NULL,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pos_sync_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"pos_connection_id" uuid NOT NULL,
	"branch_id" uuid,
	"job_type" "pos_sync_job_type" NOT NULL,
	"status" "pos_sync_job_status" DEFAULT 'queued' NOT NULL,
	"idempotency_key" varchar(128),
	"source_file_hash" varchar(64),
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"records_total" integer DEFAULT 0 NOT NULL,
	"records_success" integer DEFAULT 0 NOT NULL,
	"records_failed" integer DEFAULT 0 NOT NULL,
	"error_summary" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "external_product_mappings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"pos_connection_id" uuid NOT NULL,
	"branch_product_id" uuid NOT NULL,
	"external_product_id" varchar(128) NOT NULL,
	"external_sku" varchar(80),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pos_connections" ADD CONSTRAINT "pos_connections_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_connections" ADD CONSTRAINT "pos_connections_tenant_branch_fk" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_connections" ADD CONSTRAINT "pos_connections_tenant_id_unique" UNIQUE ("tenant_id","id");--> statement-breakpoint
ALTER TABLE "pos_sync_jobs" ADD CONSTRAINT "pos_sync_jobs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_sync_jobs" ADD CONSTRAINT "pos_sync_jobs_tenant_connection_fk" FOREIGN KEY ("tenant_id","pos_connection_id") REFERENCES "public"."pos_connections"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_sync_jobs" ADD CONSTRAINT "pos_sync_jobs_tenant_branch_fk" FOREIGN KEY ("tenant_id","branch_id") REFERENCES "public"."branches"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_product_mappings" ADD CONSTRAINT "external_mappings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_product_mappings" ADD CONSTRAINT "external_mappings_tenant_connection_fk" FOREIGN KEY ("tenant_id","pos_connection_id") REFERENCES "public"."pos_connections"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_product_mappings" ADD CONSTRAINT "external_mappings_tenant_branch_product_fk" FOREIGN KEY ("tenant_id","branch_product_id") REFERENCES "public"."branch_products"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pos_connections_tenant_provider_branch_unique" ON "pos_connections" USING btree ("tenant_id","provider_name","branch_id");--> statement-breakpoint
CREATE INDEX "pos_connections_tenant_status_idx" ON "pos_connections" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "pos_sync_jobs_tenant_idempotency_unique" ON "pos_sync_jobs" USING btree ("tenant_id","idempotency_key") WHERE "pos_sync_jobs"."idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "pos_sync_jobs_tenant_status_idx" ON "pos_sync_jobs" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "external_mappings_connection_external_unique" ON "external_product_mappings" USING btree ("pos_connection_id","external_product_id");--> statement-breakpoint
