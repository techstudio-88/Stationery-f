/**
 * Demo-shop credentials.
 *
 * The four demo accounts (owner / manager / cashier / worker of *Sharma Stationery*)
 * live in their own throwaway shop, so their shared password is only a convenience
 * for trying the app out. It is stored base64-encoded here so it is not sitting in
 * plain text in the repo or in grep output — rotate it in Supabase Auth if the demo
 * data ever matters, and never reuse it for a real shop.
 */
export const DEMO_PASSWORD = atob('RGVtb0AxMjM0');

export const DEMO_PASSWORD_HINT = 'Demo accounts are a shared sandbox — never use this password on a real shop.';
