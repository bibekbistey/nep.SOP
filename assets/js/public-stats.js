/**
 * Public Stats Loader
 * Fetches site_stats from Supabase and updates the homepage hero trust grid.
 * Falls back to static values if the request fails.
 */
(function () {
  'use strict';

  const FALLBACK = {
    years_experience: 6,
    sops_delivered: 20000,
    assignments_delivered: 1000,
  };

  /**
   * Format a number for display (e.g., 20000 → "20K+").
   */
  function formatStatValue(key, value) {
    switch (key) {
      case 'years_experience':
        return value + '+ Years';
      case 'sops_delivered':
        if (value >= 1000) return Math.round(value / 1000) + 'K+';
        return value + '+';
      case 'assignments_delivered':
        if (value >= 1000) return Math.round(value / 1000) + 'K+';
        return value + '+';
      default:
        return String(value);
    }
  }

  /**
   * Update the DOM with stat values.
   */
  function updateStatsDisplay(stats) {
    const mapping = {
      years_experience: '[data-stat="years_experience"]',
      sops_delivered: '[data-stat="sops_delivered"]',
      assignments_delivered: '[data-stat="assignments_delivered"]',
    };

    Object.entries(mapping).forEach(([key, selector]) => {
      const el = document.querySelector(selector);
      if (el && stats[key] !== undefined) {
        el.textContent = formatStatValue(key, stats[key]);
      }
    });
  }

  /**
   * Initialize stats loading on page load.
   */
  async function init() {
    const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = window.NEPSOP_CONFIG || {};
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      updateStatsDisplay(FALLBACK);
      return;
    }

    try {
      const endpoint = new URL('/rest/v1/site_stats', SUPABASE_URL);
      endpoint.searchParams.set('select', Object.keys(FALLBACK).join(','));
      endpoint.searchParams.set('order', 'id.asc');
      endpoint.searchParams.set('limit', '1');
      const response = await fetch(endpoint, {
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const [stats] = await response.json();
      updateStatsDisplay(stats || FALLBACK);
    } catch (err) {
      console.error('[NEPSOP] Failed to load stats from Supabase:', err);
      updateStatsDisplay(FALLBACK);
    }
  }

  // Run on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
