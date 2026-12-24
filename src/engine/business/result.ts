/** What the business command handlers answer with. */
import type { CommandResult, RejectReason } from '../../contracts/api.ts';

export const OK: CommandResult = { ok: true };

export const rejected = (reason: RejectReason): CommandResult => ({ ok: false, reason });
