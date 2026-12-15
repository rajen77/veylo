'use strict';

const path = require('node:path');

// Shared DRM and CDN hosts supplement each service's navigation allowlist.
const SHARED_HOST_SUFFIXES = [
  'widevine.com', // licence proxy endpoints
  'googleapis.com', // Widevine licence backend
  'googlevideo.com', // media delivery
  'google.com',
  'gstatic.com',
  'akamaihd.net',
  'akamaized.net',
  'llnwd.net',
  'cloudfront.net',
  'fastly.net',
  'edgesuite.net',
];

const SERVICES = [
  {
    id: 'disneyplus',
    name: 'Disney+',
    startUrl: 'https://www.disneyplus.com/',
    backgroundColor: '#040814',
    // Preserve sign-ins created before service-specific partitions.
    partition: 'persist:veylo',
    // Disney+ restricts Linux playback and rejects Electron's user agent.
    identity: 'windows',
    icon: path.join(__dirname, '..', 'assets', 'disneyplus.jpg'),
    allowedHostSuffixes: [
      'disneyplus.com',
      'dssott.com', // Disney Streaming Services: auth, playback API
      'bamgrid.com', // Disney Streaming identity platform
      'disneystreaming.com',
      'dtci.co',
      'cdn.registerdisney.go.com',
      'd9.disney-plus.net',
      'disney-plus.net',
      'doubleclick.net', // required by the player's analytics stack
      'conviva.com', // playback telemetry, player refuses to start without it
      'scorecardresearch.com',
      'bam.nr-data.net',
      'newrelic.com',
      'bugsnag.com',
    ],
    externalHostSuffixes: [
      'help.disneyplus.com',
      'disneytermsofuse.com',
      'disneyprivacycenter.com',
      'disney.com',
      'd23.com',
    ],
  },
  {
    id: 'netflix',
    name: 'Netflix',
    startUrl: 'https://www.netflix.com/',
    backgroundColor: '#141414',
    partition: 'persist:veylo-netflix',
    // Netflix checks the claimed platform against the Linux Widevine CDM.
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'netflix.jpg'),
    allowedHostSuffixes: [
      'netflix.com', // site, sign-in, account
      'nflxvideo.net', // media delivery and DRM licences
      'nflximg.net', // artwork
      'nflximg.com',
      'nflxext.com', // static assets
      'nflxso.net', // service endpoints
      'nflxso.com',
      'netflixd.com', // device and playback telemetry
    ],
    externalHostSuffixes: [
      'help.netflix.com',
    ],
  },
  {
    id: 'hbomax',
    name: 'Max',
    startUrl: 'https://www.max.com/',
    backgroundColor: '#080814',
    partition: 'persist:veylo-hbomax',
    // Keep the platform consistent with Widevine's Linux identity.
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'hbomax.jpg'),
    allowedHostSuffixes: [
      'max.com', // site, sign-in, account, playback and media APIs
      'hbomax.com', // legacy brand: auth and playback endpoints
      'discomax.com', // Max API platform (telegraph, images, playback)
      'hbo.com', // legacy HBO links and assets
      'azurefd.net', // Azure Front Door CDN used for stream delivery
    ],
    externalHostSuffixes: [
      'help.max.com',
      'help.hbomax.com',
    ],
  },
  {
    id: 'appletv',
    name: 'Apple TV+',
    startUrl: 'https://tv.apple.com/',
    backgroundColor: '#000000',
    partition: 'persist:veylo-appletv',
    // Apple TV+ rejects Linux browser identities.
    identity: 'windows',
    icon: path.join(__dirname, '..', 'assets', 'appletv.jpg'),
    allowedHostSuffixes: [
      'apple.com', // site, sign-in (appleid), account, store APIs
      'aiv-cdn.net', // Apple iTunes video: stream manifests and segments
      'mzstatic.com', // artwork and static assets
      'itunes.com', // legacy store endpoints still referenced by the player
    ],
    externalHostSuffixes: [
      'support.apple.com',
    ],
  },
  {
    id: 'primevideo',
    name: 'Prime Video',
    startUrl: 'https://www.primevideo.com/',
    backgroundColor: '#0f171e',
    partition: 'persist:veylo-primevideo',
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'primevideo.jpg'),
    allowedHostSuffixes: [
      'primevideo.com', // site, sign-in, account, playback and media APIs
      'amazonvideo.com', // legacy brand endpoints still referenced by the player
      // Sign-in redirects to the user's regional Amazon domain.
      'amazon.com',
      'amazon.co.uk',
      'amazon.de',
      'amazon.fr',
      'amazon.it',
      'amazon.es',
      'amazon.nl',
      'amazon.se',
      'amazon.pl',
      'amazon.com.br',
      'amazon.ca',
      'amazon.com.mx',
      'amazon.com.au',
      'amazon.co.jp',
      'amazon.in',
      'amazon.sg',
      'amazon.ae',
      'amazon.sa',
      'amazon.com.tr',
      'amazon.eg',
      'pv-cdn.net', // stream manifests and segments
      'aiv-cdn.net', // Amazon video CDN: manifests and segments
      'aiv-delivery.net', // stream delivery
      'media-amazon.com', // images and static assets
      'ssl-images-amazon.com', // legacy image CDN
      'a2z.com', // playback service endpoints (video.a2z.com)
      'doubleclick.net', // required by the player's analytics stack
    ],
  },
  {
    id: 'skyshowtime',
    name: 'SkyShowtime',
    startUrl: 'https://www.skyshowtime.com/',
    backgroundColor: '#0b1220',
    partition: 'persist:veylo-skyshowtime',
    // The catalogue regions are listed in skyshowtime.com/sitemap.xml.
    availableIn: ['AD', 'AL', 'BA', 'BG', 'CZ', 'DK', 'ES', 'FI', 'HR', 'HU', 'ME', 'MK', 'NL', 'NO', 'PL', 'PT', 'RO', 'RS', 'SE', 'SI', 'SK', 'XK'],
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'skyshowtime.jpg'),
    allowedHostSuffixes: [
      'skyshowtime.com', // site, sign-in (auth.*), account, playback APIs (sas.skyshowtime.com)
      'skyshowtime.net', // service endpoints referenced by the player
    ],
  },
  {
    id: 'crunchyroll',
    name: 'Crunchyroll',
    startUrl: 'https://www.crunchyroll.com/',
    backgroundColor: '#1f1f1f',
    partition: 'persist:veylo-crunchyroll',
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'crunchyroll.jpg'),
    allowedHostSuffixes: [
      'crunchyroll.com', // site, sign-in, account, playback and media APIs
      'crunchyroll.net', // static assets and media delivery
      'crunchyroll.tv', // short links referenced by the player
    ],
  },
  {
    id: 'plutotv',
    name: 'Pluto TV',
    startUrl: 'https://pluto.tv/',
    backgroundColor: '#1b1145',
    partition: 'persist:veylo-plutotv',
    // Catalogue regions follow pluto.tv/sitemap/.
    availableIn: ['US', 'CA', 'GB', 'DE', 'AT', 'CH', 'FR', 'IT', 'ES', 'DK', 'NO', 'SE', 'AR', 'BO', 'BR', 'CL', 'CO', 'CR', 'DO', 'EC', 'SV', 'GT', 'HN', 'MX', 'NI', 'PA', 'PY', 'PE', 'UY', 'VE'],
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'plutotv.jpg'),
    allowedHostSuffixes: [
      'pluto.tv', // site, guide, player, auth, and the *.prd.pluto.tv service/CDN hosts
      'plutotv.net', // legacy service endpoints still referenced by the player
      'paramount.com', // Paramount Streaming: consent delivery (cdn.privacy.paramount.com) and shared account infrastructure
      'ketchcdn.com', // consent management (global.ketchcdn.com)
      'adobedc.net', // Adobe Experience Platform consent/analytics (data.adobedc.net)
      'datadoghq.com', // client-side telemetry
    ],
  },
  {
    id: 'tubi',
    name: 'Tubi',
    startUrl: 'https://tubitv.com/',
    backgroundColor: '#160b04',
    partition: 'persist:veylo-tubi',
    // Regions follow Tubi's help page for devices outside the US.
    availableIn: ['US', 'CA', 'MX', 'GB', 'AU', 'NZ', 'PR', 'CR', 'EC', 'SV', 'GT', 'PA'],
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'tubi.jpg'),
    allowedHostSuffixes: [
      'tubitv.com', // site, sign-in, account and playback APIs
      'tubi.tv', // service endpoints and the GDPR interstitial (gdpr.tubi.tv)
      'tubi.io', // media delivery and previews (video-previews-cdn.production-public.tubi.io)
    ],
  },
  {
    id: 'peacock',
    name: 'Peacock',
    startUrl: 'https://www.peacocktv.com/',
    backgroundColor: '#0a0a0a',
    partition: 'persist:veylo-peacock',
    availableIn: ['US', 'AS', 'GU', 'MP', 'PR', 'VI'],
    // Peacock's supported desktop browsers exclude Linux.
    identity: 'windows',
    icon: path.join(__dirname, '..', 'assets', 'peacock.jpg'),
    allowedHostSuffixes: [
      'peacocktv.com', // site, sign-in (id.*), account, playback (ovp.*), CDN (*.cdn.peacocktv.com)
      'peacock.com', // legacy brand domain
      'nbcuott.com', // NBCUniversal OTT platform APIs (atom.*, prod.*)
      'nbcuni.com', // NBCUniversal shared endpoints
      'nbcuniversal.com', // corporate and privacy pages referenced by the site
      'cookielaw.org', // OneTrust consent banner (cdn.cookielaw.org)
      'adobedtm.com', // Adobe Tag Manager (assets.adobedtm.com)
      'jscrambler.com', // client-side code protection the player loads
      'ada.support', // support widget (static.ada.support)
    ],
    externalHostSuffixes: [
      'nbcuniversal.com',
      'nbcunicareers.com',
    ],
  },
  {
    id: 'paramountplus',
    name: 'Paramount+',
    startUrl: 'https://www.paramountplus.com/',
    backgroundColor: '#001438',
    partition: 'persist:veylo-paramountplus',
    // Regions follow paramountplus.com/global/ and include the US home market.
    availableIn: ['US', 'AR', 'AT', 'AU', 'BO', 'BR', 'CA', 'CH', 'CL', 'CO', 'CR', 'DE', 'DO', 'EC', 'FR', 'GB', 'GT', 'HN', 'HU', 'IE', 'IT', 'MX', 'NI', 'PA', 'PE', 'PY', 'SV', 'UY', 'VE'],
    // Paramount+'s supported desktop browsers exclude Linux.
    identity: 'windows',
    icon: path.join(__dirname, '..', 'assets', 'paramountplus.jpg'),
    allowedHostSuffixes: [
      'paramountplus.com', // site, sign-in, account, playback (karb.*, sparrow.*), intl country sites
      'paramount.com', // shared brand and privacy endpoints (privacy.*, legal.*, cdn.privacy.paramount.com)
      'cbsig.net', // CBS Interactive image CDN (thumbnails.cbsig.net)
      'cbsinteractive.com', // legacy CBS endpoints (legalterms.*)
      'pplusstatic.com', // static assets (wwwimage-intl.pplusstatic.com)
      'cookielaw.org', // OneTrust consent banner (cdn.cookielaw.org)
      'redfast.com', // engagement/consent conduit (conduit.redfast.com)
      'recaptcha.net', // sign-in captcha (www.recaptcha.net)
      'adobe.com', // entitlement check the player calls (entitlement.auth.adobe.com)
      'skyshowtime.com', // sister service cross-links (same Comcast/Paramount joint venture)
    ],
    externalHostSuffixes: [
      'help.paramountplus.com',
      'support.paramountplus.com',
    ],
  },
  {
    id: 'canalplus',
    name: 'Canal+',
    startUrl: 'https://www.canalplus.com/',
    backgroundColor: '#000000',
    partition: 'persist:veylo-canalplus',
    // Canal+ plays on Linux as-is; myCANAL is the legacy brand domain.
    identity: 'linux',
    // Markets follow the Canal+ app rollout: mainland France, the French
    // overseas territories, Poland, Switzerland, Hungary (2026), Czechia and
    // Slovakia (October 2026), French-speaking Africa and the group's Asian
    // subscription markets. Belgium follows in early 2027.
    availableIn: [
      'FR', 'PL', 'CH', 'HU', 'CZ', 'SK',
      // French overseas departments and territories
      'RE', 'GP', 'MQ', 'GF', 'YT', 'PM', 'NC', 'PF', 'WF', 'BL', 'MF',
      // French-speaking Africa
      'SN', 'CI', 'CM', 'GA', 'CG', 'CD', 'BF', 'ML', 'NE', 'TD', 'TG', 'BJ',
      'GN', 'MG', 'MU', 'RW', 'BI', 'DJ', 'MR', 'CF',
      // Asia
      'VN', 'MM',
    ],
    icon: path.join(__dirname, '..', 'assets', 'canalplus.jpg'),
    allowedHostSuffixes: [
      'canalplus.com', // site, sign-in, account, playback and media APIs
      'canal-plus.com', // identity and account endpoints (compte-canal.canal-plus.com)
      'mycanal.fr', // legacy brand domain still used for sign-in and playback
      'canal.fr', // legacy brand domain
      'cplus.fr', // short links and service endpoints
      'canalplustech.pro', // platform endpoints referenced by the player
      'privacy-center.org', // Didomi consent SDK (sdk.privacy-center.org)
      'didomi.io', // consent management
      'conviva.com', // playback telemetry, the player refuses to start without it
      'scorecardresearch.com', // audience measurement
      'doubleclick.net', // required by the player's analytics stack
    ],
    externalHostSuffixes: [
      'assistance.canalplus.com',
    ],
  },
  {
    id: 'youtube',
    name: 'YouTube',
    startUrl: 'https://www.youtube.com/',
    backgroundColor: '#0f0f0f',
    partition: 'persist:veylo-youtube',
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'youtube.jpg'),
    allowedHostSuffixes: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'],
  },
  {
    id: 'youtubemusic',
    name: 'YouTube Music',
    startUrl: 'https://music.youtube.com/',
    backgroundColor: '#030303',
    partition: 'persist:veylo-youtubemusic',
    // Google's published YouTube Music locations, excluding Russia, which is
    // listed as temporarily unavailable. South Korea requires a paid plan.
    availableIn: [
      'DZ', 'AS', 'AR', 'AW', 'AU', 'AT', 'AZ', 'BH', 'BD', 'BY', 'BE', 'BM', 'BO', 'BA',
      'BR', 'BG', 'KH', 'CA', 'KY', 'CL', 'CO', 'CR', 'HR', 'CY', 'CZ', 'DK', 'DO', 'EC',
      'EG', 'SV', 'EE', 'FI', 'FR', 'GF', 'PF', 'GE', 'DE', 'GH', 'GR', 'GP', 'GU', 'GT',
      'HN', 'HK', 'HU', 'IS', 'IN', 'ID', 'IQ', 'IE', 'IL', 'IT', 'JM', 'JP', 'JO', 'KZ',
      'KE', 'KW', 'LA', 'LV', 'LB', 'LY', 'LI', 'LT', 'LU', 'MY', 'MT', 'MX', 'MA', 'NP',
      'NL', 'NZ', 'NI', 'NG', 'MK', 'MP', 'NO', 'OM', 'PK', 'PA', 'PG', 'PY', 'PE', 'PH',
      'PL', 'PT', 'PR', 'QA', 'RE', 'RO', 'SA', 'SN', 'RS', 'SG', 'SK', 'SI', 'ZA', 'KR',
      'ES', 'LK', 'SE', 'CH', 'TW', 'TZ', 'TH', 'TN', 'TR', 'TC', 'VI', 'UG', 'UA', 'AE',
      'GB', 'US', 'UY', 'VE', 'VN', 'YE', 'ZW',
    ],
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'youtube_music.jpg'),
    allowedHostSuffixes: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'],
  },
  {
    id: 'plex',
    name: 'Plex',
    startUrl: 'https://app.plex.tv/desktop/',
    backgroundColor: '#1f1f1f',
    partition: 'persist:veylo-plex',
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'plex.jpg'),
    allowedHostSuffixes: ['plex.tv'],
    externalHostSuffixes: ['support.plex.tv'],
  },
  {
    id: 'viki',
    name: 'Rakuten Viki',
    startUrl: 'https://www.viki.com/',
    backgroundColor: '#00c9ff',
    partition: 'persist:veylo-viki',
    // Viki's supported desktop browsers exclude Linux.
    identity: 'windows',
    // Viki is available in most countries; the list follows its support article.
    availableIn: [
      // Africa
      'DZ', 'AO', 'BJ', 'BW', 'BF', 'BI', 'CM', 'CV', 'CF', 'TD', 'KM', 'CG', 'CI', 'CD',
      'DJ', 'EG', 'GQ', 'ER', 'SZ', 'ET', 'GA', 'GM', 'GH', 'GN', 'GW', 'KE', 'LS', 'LR',
      'LY', 'MA', 'MG', 'MW', 'ML', 'MR', 'MU', 'MZ', 'NA', 'NE', 'NG', 'RW', 'SC', 'SO',
      'RE', 'ST', 'SN', 'SL', 'ZA', 'SH', 'TZ', 'TG', 'TN', 'UG', 'EH', 'ZM', 'ZW',
      // Asia
      'AF', 'AM', 'AZ', 'BH', 'BD', 'BT', 'BN', 'KH', 'CN', 'CY', 'TL', 'GE', 'HK', 'IN',
      'ID', 'IQ', 'IL', 'JP', 'JO', 'KZ', 'KW', 'KG', 'LA', 'LB', 'MO', 'MY', 'MV', 'MN',
      'NP', 'PS', 'OM', 'PK', 'PH', 'QA', 'SA', 'SG', 'LK', 'TW', 'TJ', 'TH', 'TR', 'TM',
      'AE', 'UZ', 'VN', 'YE',
      // Europe
      'AL', 'AD', 'AT', 'BE', 'BA', 'BG', 'HR', 'CZ', 'DK', 'EE', 'FO', 'FI', 'FR', 'DE',
      'GI', 'GR', 'VA', 'HU', 'IS', 'IE', 'IM', 'IT', 'LV', 'LI', 'LT', 'LU', 'MT', 'MD',
      'MC', 'ME', 'MK', 'NL', 'NO', 'PL', 'PT', 'RO', 'SM', 'RS', 'SK', 'SI', 'ES', 'SE',
      'CH', 'UA', 'GB',
      // Americas
      'AI', 'AG', 'AR', 'AW', 'BS', 'BB', 'BZ', 'BM', 'BO', 'BR', 'VG', 'CA', 'KY', 'CL',
      'CO', 'CR', 'DM', 'DO', 'EC', 'SV', 'FK', 'GF', 'GL', 'GD', 'GP', 'GT', 'GY', 'HT',
      'HN', 'JM', 'MQ', 'MX', 'MS', 'NI', 'PA', 'PY', 'PE', 'PR', 'KN', 'LC', 'VC', 'PM',
      'SR', 'TT', 'TC', 'VI', 'US', 'UY', 'VE',
      // Oceania
      'AS', 'AU', 'CK', 'FJ', 'PF', 'GU', 'KI', 'MH', 'FM', 'NR', 'NC', 'NZ', 'NU', 'MP',
      'PW', 'PG', 'PN', 'WS', 'SB', 'TK', 'TO', 'TV', 'VU', 'WF',
    ],
    icon: path.join(__dirname, '..', 'assets', 'rakutenviki.jpg'),
    allowedHostSuffixes: [
      'viki.com', // site, sign-in, account, playback and media APIs
      'viki.co', // short links and service endpoints
      'viki.net', // API and static assets (api.viki.net, static.viki.net)
    ],
    externalHostSuffixes: [
      'support.viki.com',
    ],
  },
  {
    id: 'kocowa',
    name: 'KOCOWA+',
    startUrl: 'https://www.kocowa.com/',
    backgroundColor: '#121212',
    partition: 'persist:veylo-kocowa',
    // KOCOWA+ lists Linux among its supported platforms as long as Chrome is used.
    identity: 'linux',
    // Markets follow the "Available Countries" help article: the Americas,
    // Europe and Oceania.
    availableIn: [
      // Americas
      'AG', 'AR', 'AW', 'BS', 'BB', 'BZ', 'BM', 'BO', 'BR', 'CA', 'CL', 'CO', 'CR', 'CU',
      'CW', 'DM', 'DO', 'EC', 'SV', 'GD', 'GT', 'GY', 'HT', 'HN', 'JM', 'MX', 'NI', 'PA',
      'PY', 'PE', 'PR', 'KN', 'LC', 'VC', 'SR', 'TT', 'US', 'UM', 'UY', 'VE', 'VG', 'VI',
      // Europe
      'AT', 'AZ', 'BE', 'BA', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR',
      'HU', 'IS', 'IE', 'IT', 'LV', 'LI', 'LT', 'LU', 'MT', 'NL', 'NO', 'PL', 'PT', 'MK',
      'RO', 'SK', 'SI', 'ES', 'SE', 'CH', 'UA', 'GB',
      // Oceania
      'AS', 'AU', 'GU', 'NZ', 'MP', 'WS',
    ],
    icon: path.join(__dirname, '..', 'assets', 'kocowaplus.jpg'),
    allowedHostSuffixes: [
      'kocowa.com', // site, sign-in, account, playback and media APIs
      'kcpglob.com', // authentication API (api.da.kcpglob.com)
      'kocowacon.com', // playback telemetry (middleware.record.kocowacon.com)
      'imgix.net', // image CDN (kocowa-img.imgix.net)
      'brightcove.net', // video player (players.brightcove.net)
      'brightcove.com', // playback API and Widevine licence proxy (wvlic.brightcove.com)
      'brightcovecdn.com', // media delivery
      'boltdns.net', // Dynamic Delivery manifests and segments
      'akafms.net', // media delivery
      'llnw.net', // media delivery
      'recurly.com', // subscription checkout (js.recurly.com)
      'stripe.com', // card checkout (js.stripe.com)
      'cookielaw.org', // OneTrust consent SDK
      'zendesk.com', // in-page help widget
      'apple.com', // Sign in with Apple (appleid.apple.com)
      'cdn-apple.com', // Sign in with Apple SDK (appleid.cdn-apple.com)
      'ondemandkorea.com', // sister-service OAuth sign-in
      'doubleclick.net', // advertising stack required by the player
      'googleadservices.com', // advertising stack
      'googletagmanager.com', // tag manager
      'google-analytics.com', // audience measurement
      'facebook.net', // Facebook SDK loaded by the site
      'appsflyer.com', // install attribution
      'sibautomation.com', // marketing automation
      'lijit.com', // ad exchange
      'jsdelivr.net', // user-agent parser loaded by the player
      'firebaseio.com', // Firebase realtime database
      'firebaseapp.com', // Firebase authentication handler
      'appspot.com', // Firebase project endpoints
    ],
    externalHostSuffixes: [
      'help.kocowa.com',
      'support.apple.com',
      'my.roku.com',
      'amazon.com',
      'facebook.com',
      'instagram.com',
      'tiktok.com',
      'twitter.com',
      'x.com',
      'youtube.com',
      'vimeo.com',
      'vzaar.com',
      'bit.ly',
      'bitly.com',
      'git.io',
    ],
  },
  {
    id: 'youku',
    name: 'Youku',
    startUrl: 'https://www.youku.tv/',
    // The site renders its dark theme on this background.
    backgroundColor: '#16161a',
    partition: 'persist:veylo-youku',
    // The player only distinguishes Macintosh, Firefox and IE; Linux is fine.
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'youku.jpg'),
    allowedHostSuffixes: [
      'youku.tv', // site, MTOP API (acs.youku.tv), account and payment
      'youku.com', // MTOP API (acs.youku.com), account, search and channel pages
      'alicdn.com', // scripts, styles, images and legal pages
      'ykimg.com', // image CDN (m.ykimg.com, vthumb.ykimg.com)
      'cibntv.net', // video CDN and passport (vali-g1.cp31.ott.cibntv.net)
      'mmstat.com', // Alibaba analytics (log.mmstat.com, gm.mmstat.com)
      'aliapp.org', // device identifier (ynuf.aliapp.org)
      'miaozhen.com', // advertising measurement (yktd.m.cn.miaozhen.com)
      'taobao.com', // telemetry and the Taobao sign-in flow
      'tmall.com', // third-party cookie probe the header embeds
      'alipay.com', // Alipay sign-in
      'tudou.com', // sister-service sign-in and playback links
      'soku.com', // sister-service sign-in
      'laifeng.com', // sister-service sign-in
      'jingguan.ai', // sister-service sign-in
      'wasu.tv', // partner sign-in
    ],
    externalHostSuffixes: [
      'itunes.apple.com',
      'lingxigames.com',
      'aliwx.com.cn',
      'uc.cn',
      'xiami.com',
      'alibabapictures.com',
      'jubao.alibaba.com',
      // Regulatory links in the site footer.
      'beian.miit.gov.cn',
      'cyberpolice.mps.gov.cn',
      'scjgj.sh.gov.cn',
      '12377.cn',
      'beian.gov.cn',
      'beijing.gov.cn',
      'bjjubao.org',
      'shdf.gov.cn',
      'shjbzx.cn',
    ],
  },
  {
    id: 'bilibili',
    name: 'Bilibili',
    startUrl: 'https://www.bilibili.com/',
    // The site renders its light theme on this background.
    backgroundColor: '#f1f2f3',
    partition: 'persist:veylo-bilibili',
    // The player only rejects IE, Trident and browsers without URL support.
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'bilibili.jpg'),
    allowedHostSuffixes: [
      'bilibili.com', // site, API, passport, space, live, message and search
      'hdslb.com', // static assets and images (s1.hdslb.com, i0.hdslb.com)
      'bilivideo.com', // video CDN (upos-*) and the DRM licence endpoint
      'b23.tv', // short links
      'bilibili.tv', // international site, used by the account transfer flow
      'bstarstatic.com', // international static assets (p.bstarstatic.com)
      'checktrustworthiness.com', // risk device fingerprint (global-h5uni.*)
      'shuzilm.cn', // risk device fingerprint (hdaa.shuzilm.cn)
      'biligame.com', // sibling site linked from the header
    ],
    externalHostSuffixes: [
      'huasheng.cn',
      'updream.cn',
    ],
  },
  {
    id: 'sweettv',
    name: 'sweet.tv',
    startUrl: 'https://sweet.tv/',
    // The site renders its dark theme on this background.
    backgroundColor: '#081016',
    partition: 'persist:veylo-sweettv',
    // The player picks Widevine on Chromium and only falls back to PlayReady
    // elsewhere, so Linux plays as-is.
    identity: 'linux',
    // Markets the site publishes localised storefronts for. The API reports a
    // wider list, but these are the ones with a browsable catalogue.
    availableIn: [
      'AL', 'BA', 'BG', 'CY', 'CZ', 'EE', 'GR', 'HR', 'HU', 'LT', 'LV',
      'ME', 'MK', 'PL', 'RO', 'RS', 'SI', 'SK', 'UA',
    ],
    icon: path.join(__dirname, '..', 'assets', 'sweettv.jpg'),
    allowedHostSuffixes: [
      'sweet.tv', // site, API (api.sweet.tv), images, billing and checkout
      'fastad.pro', // video CDN the stream API hands out (stitch-eu.fastad.pro)
      'privacy-center.org', // Didomi consent SDK (sdk.privacy-center.org)
      'googletagmanager.com', // tag manager and analytics
      'googlesyndication.com', // advertising
      'doubleclick.net', // advertising measurement
      'cloudflareinsights.com', // audience measurement
      'sentry.io', // error reporting
      'clarity.ms', // session analytics
      'tiktok.com', // advertising pixel
      'tiktokw.us', // advertising pixel endpoint
      'facebook.net', // advertising pixel
      'amazonaws.com', // advertising pixel endpoint
    ],
    externalHostSuffixes: [
      'developers.facebook.com',
      'news.google.com',
    ],
  },
  {
    id: 'kanopy',
    name: 'Kanopy',
    startUrl: 'https://www.kanopy.com/',
    // The site renders its dark theme on this background.
    backgroundColor: '#000000',
    partition: 'persist:veylo-kanopy',
    // The player probes Widevine first and only falls back to PlayReady and
    // FairPlay, so Linux plays as-is.
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'kanopy.jpg'),
    allowedHostSuffixes: [
      'kanopy.com', // site, KAPI, sign-in, artwork and the media hosts
      'kanopy.com.au', // Australian storefront
      'kanopystreaming.com', // legacy domain and the manifest host
      'overdrive.com', // Kanopy is an OverDrive company: metrics and geolocation
      'litix.io', // video analytics (img.litix.io)
      'zencdn.net', // video.js player bundle (vjs.zencdn.net)
      'keyos.com', // Axinom KeyOS DRM licence service
      'googletagmanager.com', // tag manager and analytics
      'firebaseio.com', // realtime config (kanopy-ad362.firebaseio.com)
      'firebaseapp.com', // Firebase auth handler
    ],
    externalHostSuffixes: [
      'help.kanopy.com',
      'lib.kanopy.com',
      'careers.kanopy.com',
      'press.kanopy.com',
      'survey.alchemer.com',
      'bcorp.com',
      'plotthreadsshop.com',
      'apps.apple.com',
      'play.google.com',
      'channelstore.roku.com',
      'amazon.com',
      'facebook.com',
      'instagram.com',
      'threads.net',
      'bsky.app',
    ],
  },
  {
    id: 'stremio',
    name: 'Stremio',
    noteKey: 'picker.stremioNote',
    startUrl: 'https://web.stremio.com/',
    // The site renders its dark theme on this background.
    backgroundColor: '#0c0b11',
    partition: 'persist:veylo-stremio',
    // Stremio serves no DRM-protected content, so the platform claim only
    // affects site compatibility.
    identity: 'linux',
    icon: path.join(__dirname, '..', 'assets', 'stremio.jpg'),
    allowedHostSuffixes: [
      'stremio.com', // site and the web app shell
      'strem.io', // addon catalogue, metadata and artwork (v3-cinemeta, yt)
      'stremio.net', // addon cache (caching.stremio.net)
      'metahub.space', // poster and backdrop images (images.metahub.space)
      'appleid.cdn-apple.com', // Sign in with Apple
    ],
    externalHostSuffixes: [
      'blog.stremio.com',
      'stremio.zendesk.com',
      'github.com',
      'reddit.com',
      'facebook.com',
      'instagram.com',
      'twitter.com',
      'x.com',
      'youtube.com',
      'twitch.tv',
      'imdb.com',
      'netflix.com',
      'amazon.com',
      'play.google.com',
    ],
  },
];

const DEFAULT_SERVICE_ID = 'disneyplus';

function getService(id) {
  return SERVICES.find((service) => service.id === id) || null;
}

function allowedHostSuffixes(service) {
  if (!service) return [];
  return [...(service.allowedHostSuffixes || []), ...SHARED_HOST_SUFFIXES];
}

function resolveService(id) {
  return getService(id) || getService(DEFAULT_SERVICE_ID);
}

/**
 * A service without an `availableIn` list is treated as available everywhere.
 * A restricted service returns false for an unknown country; callers should
 * distinguish unknown from confirmed unavailability when displaying it.
 *
 * @param {object} service
 * @param {string|null} country ISO 3166-1 alpha-2 code, or null when unknown
 */
function availableInRegion(service, country) {
  if (!service || !service.availableIn) return true;
  if (!country) return false;
  return service.availableIn.includes(country);
}

function visibleServices(country) {
  return SERVICES.filter((service) => availableInRegion(service, country));
}

function orderedServices(prefs, country) {
  const order = new Map((prefs.serviceOrder || []).map((id, index) => [id, index]));
  const favorites = new Set(prefs.favorites || []);
  return SERVICES
    .filter((service) => !prefs.hideUnavailable || availableInRegion(service, country))
    .map((service, index) => ({ service, index }))
    .sort((a, b) => Number(favorites.has(b.service.id)) - Number(favorites.has(a.service.id)) ||
      (order.get(a.service.id) ?? Infinity) - (order.get(b.service.id) ?? Infinity) ||
      a.index - b.index)
    .map(({ service }) => service);
}

function moveService(prefs, country, id, direction) {
  const favorites = new Set(prefs.favorites);
  const group = orderedServices(prefs, country)
    .filter((service) => favorites.has(service.id) === favorites.has(id));
  const index = group.findIndex((service) => service.id === id);
  const target = group[index + direction];
  if (index < 0 || !target || ![-1, 1].includes(direction)) return prefs;
  const order = orderedServices({ ...prefs, hideUnavailable: false }, country).map((service) => service.id);
  const from = order.indexOf(id);
  const to = order.indexOf(target.id);
  [order[from], order[to]] = [order[to], order[from]];
  return { ...prefs, serviceOrder: order };
}

module.exports = {
  SERVICES,
  DEFAULT_SERVICE_ID,
  SHARED_HOST_SUFFIXES,
  getService,
  allowedHostSuffixes,
  resolveService,
  availableInRegion,
  visibleServices,
  orderedServices,
  moveService,
};
