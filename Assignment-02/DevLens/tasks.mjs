export const tasks = [
  [401, 90, "authentication"],
  [429, 105, "rate_limit"],
  [503, 345, "server_error"],
  [404, 62, "not_found"],
  [200, 3100, "slow"],
  [200, 85, "healthy"],
].map(([status, duration, expected]) => ({ status, duration, expected }));
