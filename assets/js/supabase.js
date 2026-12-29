/**
 * Supabase Client Module
 * Initializes and exports a single Supabase client instance.
 */
(function () {
  'use strict';

  const cfg = window.NEPSOP_CONFIG || {};
  const url = cfg.SUPABASE_URL?.trim();
  const key = cfg.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key || !window.supabase?.createClient) return;

  const client = window.supabase.createClient(url, key);

  // Admin modules reference NEPSOP.supabase
  const NEPSOP = (window.NEPSOP = window.NEPSOP || {});
  NEPSOP.supabase = client;

  // Public modules reference window.NEPSOP_SUPABASE (backward compat)
  window.NEPSOP_SUPABASE = client;
})();
