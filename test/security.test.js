'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  isAllowed,
  upgradeToHttps,
  isExternal,
  hostMatches,
  applyRequestPolicy,
} = require('../src/security');
const {
  SERVICES,
  DEFAULT_SERVICE_ID,
  allowedHostSuffixes,
  getService,
  resolveService,
} = require('../src/services');

const disney = getService('disneyplus');
const netflix = getService('netflix');

describe('hostMatches', () => {
  it('matches the suffix itself and its subdomains only', () => {
    assert.equal(hostMatches('netflix.com', ['netflix.com']), true);
    assert.equal(hostMatches('www.netflix.com', ['netflix.com']), true);
    assert.equal(hostMatches('NETFLIX.COM', ['netflix.com']), true);
    assert.equal(hostMatches('evilnetflix.com', ['netflix.com']), false);
    assert.equal(hostMatches('netflix.com.evil.example', ['netflix.com']), false);
  });
});

describe('isAllowed', () => {
  it('allows the service hosts and the shared CDN suffixes', () => {
    assert.equal(isAllowed('https://www.disneyplus.com/browse', disney), true);
    assert.equal(isAllowed('https://vod-ak.akamaized.net/video.mp4', disney), true);
    assert.equal(isAllowed('https://www.netflix.com/watch', netflix), true);
  });

  it('allows the new services and their sign-in or consent navigation', () => {
    for (const id of ['youtube', 'youtubemusic']) {
      const service = getService(id);
      assert.equal(isAllowed('https://consent.youtube.com/', service), true);
      assert.equal(isAllowed('https://accounts.google.com/', service), true);
      assert.equal(isAllowed('https://www.youtube.com/watch?v=example', service), true);
      assert.equal(isAllowed('https://youtube.com.example.invalid/', service), false);
    }
    const plex = getService('plex');
    assert.equal(isAllowed('https://app.plex.tv/desktop/', plex), true);
    assert.equal(isAllowed('https://www.plex.tv/sign-in/', plex), true);
    assert.equal(isAllowed('https://plex.tv.example.invalid/', plex), false);
  });

  it('allows the Canal+ hosts and refuses look-alike domains', () => {
    const canal = getService('canalplus');
    assert.equal(isAllowed('https://www.canalplus.com/', canal), true);
    assert.equal(isAllowed('https://www.mycanal.fr/', canal), true);
    assert.equal(isAllowed('https://compte-canal.canal-plus.com/', canal), true);
    assert.equal(isAllowed('https://static.canalplus.com/app.js', canal), true);
    assert.equal(isAllowed('https://canalplus.com.example.invalid/', canal), false);
    assert.equal(isAllowed('https://evilcanalplus.com/', canal), false);
  });

  it('allows the Rakuten Viki hosts and refuses look-alike domains', () => {
    const viki = getService('viki');
    assert.equal(isAllowed('https://www.viki.com/', viki), true);
    assert.equal(isAllowed('https://api.viki.net/v4/videos', viki), true);
    assert.equal(isAllowed('https://static.viki.com/app.js', viki), true);
    assert.equal(isAllowed('https://viki.com.example.invalid/', viki), false);
    assert.equal(isAllowed('https://evilviki.com/', viki), false);
  });

  it('allows the KOCOWA+ hosts and refuses look-alike domains', () => {
    const kocowa = getService('kocowa');
    assert.equal(isAllowed('https://www.kocowa.com/', kocowa), true);
    assert.equal(isAllowed('https://prod-fms.kocowa.com/api', kocowa), true);
    assert.equal(isAllowed('https://api.da.kcpglob.com/api/common/request_auth', kocowa), true);
    assert.equal(isAllowed('https://kocowa-img.imgix.net/poster.jpg', kocowa), true);
    assert.equal(isAllowed('https://players.brightcove.net/123/default/index.html', kocowa), true);
    assert.equal(isAllowed('https://wvlic.brightcove.com/proxy/123', kocowa), true);
    assert.equal(isAllowed('https://manifest.prod.boltdns.net/manifest.mpd', kocowa), true);
    assert.equal(isAllowed('https://js.stripe.com/v3/', kocowa), true);
    assert.equal(isAllowed('https://accounts.google.com/o/oauth2/auth', kocowa), true);
    assert.equal(isAllowed('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js', kocowa), true);
    assert.equal(isAllowed('https://kocowa.com.example.invalid/', kocowa), false);
    assert.equal(isAllowed('https://evil-kocowa.com/', kocowa), false);
    assert.equal(isAllowed('https://evilimgix.net/', kocowa), false);
    assert.equal(isExternal('https://help.kocowa.com/', kocowa), true);
    assert.equal(isExternal('https://www.kocowa.com/', kocowa), false);
  });

  it('allows the Youku hosts and refuses look-alike domains', () => {
    const youku = getService('youku');
    assert.equal(isAllowed('https://www.youku.tv/', youku), true);
    assert.equal(isAllowed('https://acs.youku.tv/h5/mtop.youku.vip.xtop.member.profile.get/1.0/', youku), true);
    assert.equal(isAllowed('https://acs.youku.com/h5/mtop.youku.soku.yksearch/1.0/', youku), true);
    assert.equal(isAllowed('https://g.alicdn.com/youku-node/pc-pages-v2/4.1.90/static/js/Page.chunk.js', youku), true);
    assert.equal(isAllowed('https://m.ykimg.com/0584000061B0112313F7FF0951862752', youku), true);
    assert.equal(isAllowed('https://vali-g1.cp31.ott.cibntv.net/youku/6510-2954/video.mp4', youku), true);
    assert.equal(isAllowed('https://log.mmstat.com/eg.js', youku), true);
    assert.equal(isAllowed('https://ynuf.aliapp.org/service/um.json', youku), true);
    assert.equal(isAllowed('https://cnpassport.youku.tv/', youku), true);
    assert.equal(isAllowed('https://pay.youku.tv/', youku), true);
    assert.equal(isAllowed('https://youku.tv.example.invalid/', youku), false);
    assert.equal(isAllowed('https://evilyouku.tv/', youku), false);
    assert.equal(isAllowed('https://evilalicdn.com/', youku), false);
    assert.equal(isExternal('https://itunes.apple.com/cn/app/id395898626', youku), true);
    assert.equal(isExternal('https://www.12377.cn/', youku), true);
    assert.equal(isExternal('https://www.youku.tv/', youku), false);
  });

  it('allows the Bilibili hosts and refuses look-alike domains', () => {
    const bilibili = getService('bilibili');
    assert.equal(isAllowed('https://www.bilibili.com/', bilibili), true);
    assert.equal(isAllowed('https://api.bilibili.com/x/player/wbi/playurl', bilibili), true);
    assert.equal(isAllowed('https://passport.bilibili.com/login', bilibili), true);
    assert.equal(isAllowed('https://space.bilibili.com/226231535', bilibili), true);
    assert.equal(isAllowed('https://s1.hdslb.com/bfs/static/player/main/core.js', bilibili), true);
    assert.equal(isAllowed('https://i0.hdslb.com/bfs/archive/cover.jpg', bilibili), true);
    assert.equal(isAllowed('https://upos-sz-mirrorali.bilivideo.com/upgcxcode/1/2/3.m4s', bilibili), true);
    assert.equal(isAllowed('https://bvc-drm.bilivideo.com/cer/bilidrm_pub.key', bilibili), true);
    assert.equal(isAllowed('https://global-h5uni.checktrustworthiness.com/report', bilibili), true);
    assert.equal(isAllowed('https://hdaa.shuzilm.cn/report', bilibili), true);
    assert.equal(isAllowed('https://b23.tv/BV1ky1Dz5E5r', bilibili), true);
    assert.equal(isAllowed('https://bilibili.com.example.invalid/', bilibili), false);
    assert.equal(isAllowed('https://evilbilibili.com/', bilibili), false);
    assert.equal(isAllowed('https://evil-hdslb.com/', bilibili), false);
    assert.equal(isAllowed('https://evilbilivideo.com/', bilibili), false);
    assert.equal(isExternal('https://www.huasheng.cn/?jumpfrom=submit', bilibili), true);
    assert.equal(isExternal('https://www.updream.cn?bsource=bili_topRight', bilibili), true);
    assert.equal(isExternal('https://www.bilibili.com/', bilibili), false);
  });

  it('allows the sweet.tv hosts and refuses look-alike domains', () => {
    const sweettv = getService('sweettv');
    assert.equal(isAllowed('https://sweet.tv/', sweettv), true);
    assert.equal(isAllowed('https://api.sweet.tv/TvService/OpenStream.json', sweettv), true);
    assert.equal(isAllowed('https://assets.sweet.tv/_nuxt/entry.js', sweettv), true);
    assert.equal(isAllowed('https://img.sweet.tv/cdn-cgi/image/format=auto/poster.webp', sweettv), true);
    assert.equal(isAllowed('https://static.sweet.tv/images/icons/countries/HU.png', sweettv), true);
    assert.equal(isAllowed('https://billing.sweet.tv/', sweettv), true);
    assert.equal(isAllowed('https://checkout.sweet.tv/', sweettv), true);
    assert.equal(isAllowed('https://stitch-eu.fastad.pro/main.m3u8?c=3960', sweettv), true);
    assert.equal(isAllowed('https://sdk.privacy-center.org/loader.js', sweettv), true);
    assert.equal(isAllowed('https://www.googletagmanager.com/gtm.js', sweettv), true);
    assert.equal(isAllowed('https://sweet.tv.example.invalid/', sweettv), false);
    assert.equal(isAllowed('https://evilsweet.tv/', sweettv), false);
    assert.equal(isAllowed('https://evilfastad.pro/', sweettv), false);
    assert.equal(isExternal('https://news.google.com/', sweettv), true);
    assert.equal(isExternal('https://developers.facebook.com/', sweettv), true);
    assert.equal(isExternal('https://sweet.tv/', sweettv), false);
  });

  it('allows the Kanopy hosts and refuses look-alike domains', () => {
    const kanopy = getService('kanopy');
    assert.equal(isAllowed('https://www.kanopy.com/', kanopy), true);
    assert.equal(isAllowed('https://www.kanopy.com/kapi/handshake', kanopy), true);
    assert.equal(isAllowed('https://auth.kanopy.com/', kanopy), true);
    assert.equal(isAllowed('https://img.kanopy.com/poster.jpg', kanopy), true);
    assert.equal(isAllowed('https://h264.kanopy.com/stream/segment.ts', kanopy), true);
    assert.equal(isAllowed('https://kmanifest.kanopystreaming.com/manifest.mpd', kanopy), true);
    assert.equal(isAllowed('https://www.kanopy.com.au/', kanopy), true);
    assert.equal(isAllowed('https://kanopy-metrics.overdrive.com/', kanopy), true);
    assert.equal(isAllowed('https://img.litix.io/', kanopy), true);
    assert.equal(isAllowed('https://vjs.zencdn.net/video.min.js', kanopy), true);
    assert.equal(isAllowed('https://fairplay.keyos.com/licence', kanopy), true);
    assert.equal(isAllowed('https://www.googletagmanager.com/gtm.js', kanopy), true);
    assert.equal(isAllowed('https://kanopy-ad362.firebaseio.com/', kanopy), true);
    assert.equal(isAllowed('https://kanopy.com.example.invalid/', kanopy), false);
    assert.equal(isAllowed('https://evilkanopy.com/', kanopy), false);
    assert.equal(isAllowed('https://eviloverdrive.com/', kanopy), false);
    assert.equal(isExternal('https://help.kanopy.com/', kanopy), true);
    assert.equal(isExternal('https://lib.kanopy.com/', kanopy), true);
    assert.equal(isExternal('https://apps.apple.com/app/id1205614510', kanopy), true);
    assert.equal(isExternal('https://www.kanopy.com/', kanopy), false);
  });

  it('allows the Stremio hosts and refuses look-alike domains', () => {
    const stremio = getService('stremio');
    assert.equal(isAllowed('https://web.stremio.com/', stremio), true);
    assert.equal(isAllowed('https://www.stremio.com/', stremio), true);
    assert.equal(isAllowed('https://app.strem.io/', stremio), true);
    assert.equal(isAllowed('https://v3-cinemeta.strem.io/manifest.json', stremio), true);
    assert.equal(isAllowed('https://v3-channels.strem.io/manifest.json', stremio), true);
    assert.equal(isAllowed('https://caching.stremio.net/publicdomainmovies.now.sh/manifest.json', stremio), true);
    assert.equal(isAllowed('https://images.metahub.space/poster/medium/tt1234567/img', stremio), true);
    assert.equal(isAllowed('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js', stremio), true);
    assert.equal(isAllowed('https://stremio.com.example.invalid/', stremio), false);
    assert.equal(isAllowed('https://evilstremio.com/', stremio), false);
    assert.equal(isAllowed('https://evilstrem.io/', stremio), false);
    assert.equal(isAllowed('https://evilmetahub.space/', stremio), false);
    assert.equal(isExternal('https://blog.stremio.com/', stremio), true);
    assert.equal(isExternal('https://stremio.zendesk.com/', stremio), true);
    assert.equal(isExternal('https://github.com/Stremio', stremio), true);
    assert.equal(isExternal('https://web.stremio.com/', stremio), false);
  });

  it('refuses other hosts, plain http and unparseable urls', () => {
    assert.equal(isAllowed('https://example.com/', disney), false);
    assert.equal(isAllowed('http://www.disneyplus.com/', disney), false);
    assert.equal(isAllowed('not a url', disney), false);
  });

  it('allows internal schemes used by the player itself', () => {
    assert.equal(isAllowed('about:blank', disney), true);
    assert.equal(isAllowed('blob:https://www.disneyplus.com/some-uuid', disney), true);
    assert.equal(isAllowed('data:text/html,<h1>preview</h1>', disney), true);
  });

  it('allows secure websocket requests on allowlisted hosts', () => {
    assert.equal(isAllowed('wss://realtime.youtube.com/socket', getService('youtube')), true);
    assert.equal(isAllowed('wss://example.com/socket', getService('youtube')), false);
  });
});

describe('upgradeToHttps', () => {
  it('rewrites plain http on an allowed host to https, keeping the path and query', () => {
    assert.equal(
      upgradeToHttps('http://www.disneyplus.com/home?x=1', disney),
      'https://www.disneyplus.com/home?x=1',
    );
    assert.equal(upgradeToHttps('http://www.netflix.com/browse', netflix), 'https://www.netflix.com/browse');
  });

  it('ignores https, non-allowed hosts, insecure external hosts and bad urls', () => {
    assert.equal(upgradeToHttps('https://www.disneyplus.com/', disney), null);
    assert.equal(upgradeToHttps('http://example.com/home', disney), null);
    assert.equal(upgradeToHttps('http://www.netflix.com/browse', disney), null);
    assert.equal(upgradeToHttps('not a url', disney), null);
  });
});

describe('applyRequestPolicy', () => {
  it('blocks insecure protocols without rejecting dynamic HTTPS and WSS CDNs', () => {
    let requestHandler;
    const session = {
      webRequest: {
        onBeforeRequest(handler) { requestHandler = handler; },
      },
    };
    applyRequestPolicy(session);
    for (const url of ['http://example.com/pixel.gif', 'file:///tmp/secret.css']) {
      let result;
      requestHandler({ url }, (next) => { result = next; });
      assert.deepEqual(result, { cancel: true });
    }
    requestHandler({ url: 'https://dynamic-cdn.example.com/styles.css' }, (next) => {
      assert.deepEqual(next, { cancel: false });
    });
    requestHandler({ url: 'wss://dynamic.example.com/socket' }, (next) => {
      assert.deepEqual(next, { cancel: false });
    });
  });
});

describe('isExternal', () => {
  it('flags service help pages and anything not allowlisted', () => {
    assert.equal(isExternal('https://help.disneyplus.com/', disney), true);
    assert.equal(isExternal('https://example.com/', disney), true);
  });

  it('does not flag the service itself', () => {
    assert.equal(isExternal('https://www.disneyplus.com/', disney), false);
  });
});

describe('services registry', () => {
  it('gives every service the shared DRM and CDN hosts', () => {
    for (const service of SERVICES) {
      const suffixes = allowedHostSuffixes(service);
      assert.ok(suffixes.includes('widevine.com'));
      assert.ok(suffixes.length > service.allowedHostSuffixes.length);
    }
  });

  it('falls back to the default service for unknown ids', () => {
    assert.equal(resolveService('does-not-exist').id, DEFAULT_SERVICE_ID);
    assert.equal(resolveService(undefined).id, DEFAULT_SERVICE_ID);
    assert.equal(getService('nope'), null);
  });

  it('keeps one partition and one identity per service', () => {
    const partitions = new Set(SERVICES.map((service) => service.partition));
    assert.equal(partitions.size, SERVICES.length);
    for (const service of SERVICES) {
      assert.ok(['linux', 'windows'].includes(service.identity));
      assert.ok(service.startUrl.startsWith('https://'));
    }
  });
});