export const CONSENT_STORAGE_KEY = "madebyai_cookie_consent_v1";

interface AdsenseConsentWindow extends Window {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  adsbygoogle?: Array<unknown> & { requestNonPersonalizedAds?: number };
}

/**
 * Builds the synchronous inline bootstrap script for Google Consent Mode v2 and
 * AdSense non-personalized ads defaults. Executed in `<head>` before `adsbygoogle.js`.
 */
export function buildConsentBootstrapScript(): string {
  const keyLiteral = JSON.stringify(CONSENT_STORAGE_KEY);
  return `(function(){var w=window;w.dataLayer=w.dataLayer||[];if(typeof w.gtag!=='function'){w.gtag=function(){w.dataLayer.push(arguments);};}var allowed=false;var hasChoice=false;try{var raw=w.localStorage.getItem(${keyLiteral});if(raw){var parsed=JSON.parse(raw);if(parsed&&typeof parsed.adsAndAnalytics==='boolean'){allowed=parsed.adsAndAnalytics;hasChoice=true;}}}catch(e){}var state=allowed?'granted':'denied';w.gtag('consent','default',{ad_storage:state,ad_user_data:state,ad_personalization:state,analytics_storage:state,functionality_storage:'granted',security_storage:'granted',wait_for_update:hasChoice?0:500});w.adsbygoogle=w.adsbygoogle||[];w.adsbygoogle.requestNonPersonalizedAds=allowed?0:1;})();`;
}

/**
 * Emits a Google Consent Mode v2 update signal and syncs the AdSense
 * `requestNonPersonalizedAds` flag on the client.
 */
export function applyConsentModeUpdate(adsAndAnalytics: boolean): void {
  if (typeof window === "undefined") return;

  const w = window as AdsenseConsentWindow;
  w.dataLayer = w.dataLayer || [];
  if (typeof w.gtag !== "function") {
    w.gtag = function gtagProxy() {
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer?.push(arguments);
    };
  }

  const state = adsAndAnalytics ? "granted" : "denied";
  w.gtag("consent", "update", {
    ad_storage: state,
    ad_user_data: state,
    ad_personalization: state,
    analytics_storage: state,
  });

  w.adsbygoogle = w.adsbygoogle || [];
  w.adsbygoogle.requestNonPersonalizedAds = adsAndAnalytics ? 0 : 1;
}
