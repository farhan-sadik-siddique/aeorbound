import { createContext, useContext, type ReactNode } from 'react';

export type DataSourceMode = 'supabase' | 'demo';

const DataSourceContext = createContext<DataSourceMode>('supabase');

export interface DataSourceProviderProps {
  mode: DataSourceMode;
  children: ReactNode;
}

export function DataSourceProvider({ mode, children }: DataSourceProviderProps) {
  return <DataSourceContext.Provider value={mode}>{children}</DataSourceContext.Provider>;
}

export function useDataSource(): DataSourceMode {
  return useContext(DataSourceContext);
}
