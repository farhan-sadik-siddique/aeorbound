import type { Database } from '../../../types/database';

export type RepairStatus =
  | 'cooling_off'
  | 'writing'
  | 'revealed'
  | 'agreed'
  | 'closed'
  | 'abandoned';

export type RepairOutcome = 'worked' | 'partly' | 'not_yet';

export type RepairThreadRow = Omit<
  Database['public']['Tables']['repair_threads']['Row'],
  'status' | 'outcome'
> & {
  status: RepairStatus;
  outcome: RepairOutcome | null;
};

export type RepairEntryRow = Database['public']['Tables']['repair_entries']['Row'];
export type RepairConfirmationRow =
  Database['public']['Tables']['repair_confirmations']['Row'];
