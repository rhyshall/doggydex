# Restricted teen advertising

## Policy review — November 25, 2026

Google permits advertising to teens with protections, including disabled
personalization and restrictions on sensitive content. This is not a blanket
ban on all advertising to 13–17-year-olds. Google Play's audience declaration
must still match the actual product; DoggyDex's owner confirmed an exclusively
13+ intended audience.

- [AdMob teen protections](https://support.google.com/admob/answer/12171027)
- [Google Play Families policy](https://support.google.com/googleplay/android-developer/answer/9893335)
- [Google Mobile Ads targeting](https://developers.google.com/admob/android/targeting)
- [UMP European consent](https://developers.google.com/admob/android/privacy/gdpr)
- [UMP US-state consent](https://developers.google.com/admob/android/privacy/us-iab-support)
- [Non-personalized ads and consent](https://support.google.com/admob/answer/7676680)
- [EU consent thresholds](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/legal-grounds-processing-data/are-there-any-specific-safeguards-data-about-children_en)
- [Canadian children's privacy guidance](https://www.priv.gc.ca/en/privacy-topics/privacy-for-businesses/protection-of-children-for-businesses/childrens-privacy-code/children-code-final-report-2026)

EU consent thresholds vary from 13 to 16. Non-personalized advertising does not
itself remove consent requirements for identifiers/storage. UMP's TFUA prevents
consent requests; it is neither parental consent nor proof that all local legal
requirements are satisfied. US states also have differing protections. Canadian
guidance requires meaningful consent appropriate to a young person's capacity
and the data practice. No general worldwide teen-ad permission is inferred here.

Current Google documentation recommends TFAT (`AgeRestrictedTreatment`), replacing
deprecated TFUA/TFCD. The pinned React Native bridge 15.8.3 ships Android GMA
24.6.0 and UMP 3.2.0 and does not expose TFAT. Google's documentation still describes
TFUA and maps TFUA=true to the stricter CHILD treatment. We use that supported
restriction for *all* teens, plus explicit NPA and G-rated content. This deliberately
forgoes less restrictive teen treatment. We do not assert that the app is
COPPA child-directed: TFCD remains false. Reassess this fallback when upgrading
the native SDK; do not pass an unsupported TFAT JavaScript field and assume it works.

## Implemented behavior

| Account | Advertising behavior |
| --- | --- |
| Under 13 | App access remains blocked; no ads |
| Unknown/unverified | No ads |
| 13–17, regional permission unknown/expired | No SDK import, consent request or ads through the adapter |
| 13–17, valid regional permission | TFUA=true on UMP and GMA, G content rating, explicit NPA on every request; require successful fresh UMP refresh, canRequestAds=true and NOT_REQUIRED consent/privacy-options status |
| 18+ | TFUA=false, TFCD=false, existing G content cap; standard UMP consent/privacy options and SDK permission |

Configuration precedes UMP and Mobile Ads initialization. Failed configuration,
regional permission or consent refresh fails closed. Adult/teen account changes
discard inventory and runtime consent, serialize native configuration and reject
late callbacks. Ad show rechecks permission after the frequency reservation.
No age grant, DOB handling, username, XP, quiz reward, placement, two-completion
threshold or five-minute cooldown changes are introduced.

## Regional configuration and deployment

The international adult flow is unchanged. Teen ads require an affirmative choice
in Settings, valid signed regional evidence, a current region review and SDK
permission. Configuration lives in functions/config/advertising-regions.json.

Initial reviewed subdivisions:

- Canada: AB, BC, MB, NB, NL, NS, NT, NU, ON, PE, SK and YT. Quebec is excluded
  because the stored teen category cannot prove a player is at least 14, and
  this app does not implement parental advertising consent.
- United States: CA, CT and NY. Other US states/territories remain unreviewed and
  disabled. This is deliberately not a claim of a completed 50-state legal review.
- Other countries or missing subdivisions: disabled for teens.

The config includes source links, review date/expiry, country switches, subdivision
allowlists and exclusions. To add a country or subdivision, review its rules for
the actual restricted data practices, add the explicit entry and relevant sources,
update the policy version/review expiry, and run the regional tests. Do not use a
wildcard country default. A lapsed review disables teen permissions automatically.

### Regional evidence and privacy

The implemented Cloudflare Worker in services/advertising-region uses only its
platform-provided request.cf country and regionCode. Client country, locale,
timezone and HTTP geo headers are ignored. Firebase issues a signed, one-minute
challenge after checking the authenticated teen's age and saved advertising choice.
The Worker verifies it and signs the regional response. Firebase checks the
signature, account-bound pseudonym, purpose, expiry, current choice and regional
configuration before issuing a grant. Raw IPs, DOBs, proofs and challenges are not
stored in Firestore. Only minimal choice and short-lived regional records are saved.

The signing key is never included in the app. Tokens cannot be transferred to
another Firebase account, and replay cannot extend the original deadline. Unknown
metadata, a missing service/key/URL, expired reviews, failed requests and withdrawn
choices all disable teen ads. IP geolocation is approximate, not proof of residency
or immunity to VPNs/proxies; unusual or conflicting evidence requires denial rather
than a claim of certainty. Consider a stronger regional source if release review
requires residence or more assurance than current connection location provides.

### Release setup

See [the deployment record](regional-advertising-rollout.md) for completed setup,
the test APK and the remaining coordinated client/enforcement rollout.

1. Create a cryptographically random secret of at least 32 characters. Store the
   same value as REGION_SIGNING_SECRET in the Worker and
   ADVERTISING_REGION_SIGNING_SECRET in Firebase Secret Manager. Do not paste it
   into source, .env.example, EXPO_PUBLIC variables or command-line arguments.
2. Deploy the Worker using services/advertising-region/wrangler.toml with a
   Cloudflare account. Configure platform rate limits and avoid request-body logging.
   This introduces Cloudflare as a service provider; publish the updated policy.
3. Set the Functions environment variable ADVERTISING_REGION_SERVICE_URL to the
   deployed HTTPS URL ending in /region. The authenticated challenge response
   supplies this URL to the client, allowing rollout without another APK.
   EXPO_PUBLIC_ADVERTISING_REGION_URL remains an optional build-time fallback.
   Deploy getAdvertisingRegionChallenge, getRegionalAdvertisingPermission,
   setTeenAdvertisingChoice, account cleanup and Firestore rules. TTL cleanup may
   remove advertisingEligibility documents using expiresAt.
4. Build a new Android client. The Expo plugin registers DoggyDexAdPrivacy, which
   writes Google's documented gad_rdp=1 default SharedPreferences value for teens
   before initialization/requests. On adult accounts it removes only this app's
   override, leaving UMP/GPP choices in control. Old builds lacking the bridge
   cannot serve teen ads. JavaScript-only updates cannot add the native module.
5. Verify AdMob messages, ad-tech partners, service-provider terms and data-safety
   disclosures against actual processing. No sale, behavioral targeting or profiling
   is authorized by the teen choice. Unsupported mediation remains prohibited for
   this flow. Perform physical-device/network tests for TFUA, NPA, RDP, identifier
   handling, withdrawal, cross-account changes and region transitions.

The regional Worker, secrets, new Firebase endpoints, additive record rules and
privacy page are deployed. Full age enforcement remains staged for the client
rollout; see the deployment record for the precise production boundary.

## Tests

```sh
node scripts/test-advertising-policy.cjs
node scripts/test-advertising-permission.cjs
node scripts/test-regional-advertising.cjs
node scripts/test-ad-data-processing.cjs
node scripts/test-admob-consent.cjs
node scripts/test-interstitial-ads.cjs
node scripts/test-account-age.cjs
node scripts/test-age-eligibility.cjs
node scripts/test-ad-privacy-settings.cjs
```

Tests use synthetic regional permissions; they do not grant real-player
permission or verify any production jurisdiction. Web/iOS advertising remains
disabled. Existing test/live inventory build safeguards remain in force.
