import { useCallback, useEffect, useState } from 'react';
import { apiRequest, getErrorMessage } from '../services/apiClient';

interface ApiDataState<T> {
  data: T | null;
  errorMessage: string | null;
  isLoading: boolean;
  reload: () => Promise<void>;
}

export function useApiData<T>(path: string | null): ApiDataState<T> {
  const [data, setData] = useState<T | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(path));

  const reload = useCallback(async () => {
    if (!path) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      setData(await apiRequest<T>(path));
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, errorMessage, isLoading, reload };
}
