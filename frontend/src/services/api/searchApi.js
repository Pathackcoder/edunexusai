import { apiClient } from './client.js';

/** Global search: records the signed-in person may open ({ query, groups, unavailable }). */
export const searchApi = {
  search: (q, { signal } = {}) => apiClient.get('/search', { query: { q }, signal }),
};
