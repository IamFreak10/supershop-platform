import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { auditLogs, type Database, type DatabaseConnection } from '@supershop/database';
import { DATABASE_CONNECTION } from '../database/database.module';

export interface AuditEntryInput {
  tenantId: string | null;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

@Injectable()
export class AuditService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection) {}

  async record(entry: AuditEntryInput, tx?: Database): Promise<void> {
    const client = tx ?? this.dbConn.db;
    await client.insert(auditLogs).values({
      tenantId: entry.tenantId,
      actorUserId: entry.actorUserId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      beforeData: entry.beforeData ?? null,
      afterData: entry.afterData ?? null,
      ipAddress: entry.ipAddress ?? null,
    });
  }
}

@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
