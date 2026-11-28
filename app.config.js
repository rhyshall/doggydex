// Existing production builds may be uploaded to Play testing tracks. They stay
// on Google's test inventory. Public ads require BOTH this dedicated profile and
// an explicit release-owner opt-in after the privacy/audience review.
module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...config.extra,
    admob: {
      liveAds: process.env.EAS_BUILD_PROFILE === 'public-production'
        && process.env.DOGGYDEX_PUBLIC_ADS_APPROVED === 'true',
    },
  },
});
