// Live inventory is explicitly enabled for closed testing and public releases.
// Other profiles retain demo inventory even if they inherit the approval flag.
module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...config.extra,
    admob: {
      liveAds: ['production', 'closed-testing', 'public-production'].includes(process.env.EAS_BUILD_PROFILE)
        && process.env.DOGGYDEX_PUBLIC_ADS_APPROVED === 'true',
    },
  },
});
