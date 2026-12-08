'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const {
  SERVICES,
  allowedHostSuffixes,
  getService,
  availableInRegion,
  visibleServices,
  orderedServices,
  moveService,
} = require('../src/services');
const { isAllowed, isExternal, isPermissionAllowed } = require('../src/security');
const { computeLayout } = require('../src/picker-layout');
const { serviceFromArgv } = require('../src/cli');

describe('services registry invariants', () => {
  it('has unique ids and partitions', () => {
    assert.equal(new Set(SERVICES.map((s) => s.id)).size, SERVICES.length);
    assert.equal(new Set(SERVICES.map((s) => s.partition)).size, SERVICES.length);
  });

  describe('service arrangement', () => {
    const prefs = { favorites: ['plex', 'peacock'], serviceOrder: ['peacock', 'netflix', 'plex'], hideUnavailable: false };
    it('shows all by default, putting favorites first in the saved order', () => {
      const ids = orderedServices(prefs, 'HU').map((service) => service.id);
      assert.equal(ids.length, SERVICES.length);
      assert.deepEqual(ids.slice(0, 3), ['peacock', 'plex', 'netflix']);
    });
    it('optionally hides unavailable and unknown-region services without losing their order', () => {
      const ids = orderedServices({ ...prefs, hideUnavailable: true }, 'HU').map((service) => service.id);
      assert.ok(!ids.includes('peacock'));
      assert.equal(ids[0], 'plex');
      assert.ok(!orderedServices({ ...prefs, hideUnavailable: true }, null).some((service) => service.id === 'peacock'));
      assert.equal(orderedServices(prefs, 'HU')[0].id, 'peacock');
    });
    it('moves within the favorite group and leaves hidden services intact', () => {
      const moved = moveService(prefs, 'HU', 'plex', -1);
      assert.deepEqual(orderedServices(moved, 'HU').slice(0, 2).map((service) => service.id), ['plex', 'peacock']);
      const hidden = { ...moved, hideUnavailable: true };
      assert.equal(moveService(hidden, 'HU', 'plex', 1), hidden);
      assert.equal(moveService(prefs, 'HU', 'missing', 1), prefs);
    });
  });

  for (const service of SERVICES) {
    describe(service.id, () => {
      it('has an icon file that exists', () => {
        assert.ok(fs.existsSync(service.icon), service.icon);
      });

      it('allows its own start URL and does not treat it as external', () => {
        assert.equal(isAllowed(service.startUrl, service), true);
        assert.equal(isExternal(service.startUrl, service), false);
      });

      it('refuses an unrelated host', () => {
        assert.equal(isAllowed('https://example.invalid/', service), false);
      });

      it('has a valid identity and a colour', () => {
        assert.ok(['linux', 'windows'].includes(service.identity));
        assert.match(service.backgroundColor, /^#[0-9a-f]{6}$/i);
        assert.ok(allowedHostSuffixes(service).length > 0);
      });
    });
  }
});

describe('permission policy', () => {
  it('allows playback permissions and refuses the rest', () => {
    assert.equal(isPermissionAllowed('fullscreen'), true);
    assert.equal(isPermissionAllowed('protected-media-identifier'), true);
    for (const denied of ['media', 'geolocation', 'notifications', 'midi', 'openExternal']) {
      assert.equal(isPermissionAllowed(denied), false, denied);
    }
  });
});

describe('computeLayout', () => {
  const base = { padL: 24, padR: 24, cardW: 150, gap: 12, cap: 636 };
  const work = { width: 1920, height: 1080 };

  it('caps a row at the grid max-width', () => {
    const layout = computeLayout({ ...base, cardCount: 7 }, work);
    assert.equal(layout.cols, 4);
    assert.equal(layout.rows, 2);
  });

  it('shrinks to the card count for few services', () => {
    const layout = computeLayout({ ...base, cardCount: 2 }, work);
    assert.equal(layout.cols, 2);
    assert.equal(layout.rows, 1);
    assert.equal(layout.width, 420);
  });

  it('never exceeds the work area', () => {
    const layout = computeLayout({ ...base, cap: NaN, cardCount: 30 }, { width: 500, height: 600 });
    assert.ok(layout.width <= 500);
    assert.ok(layout.cols >= 1);
  });

  it('reserves the scrollbar width so columns do not disappear when content overflows', () => {
    const layout = computeLayout(
      { ...base, cardCount: 14, cap: 1154, scrollbar: 15 },
      { width: 1920, height: 1080 },
    );
    assert.equal(layout.cols, 7);
    assert.equal(layout.rows, 2);
    assert.equal(layout.width, 48 + 7 * 150 + 6 * 12 + 15);
  });
});

describe('serviceFromArgv', () => {
  it('reads --service=<id> and --service <id>', () => {
    assert.equal(serviceFromArgv(['--service=netflix']).id, 'netflix');
    assert.equal(serviceFromArgv(['--no-sandbox', '--service', 'HBOMAX']).id, 'hbomax');
  });

  it('ignores unknown or missing services', () => {
    assert.equal(serviceFromArgv(['--service=nope']), null);
    assert.equal(serviceFromArgv([]), null);
  });

  it('opens the new services with independent sessions', () => {
    for (const id of ['youtube', 'youtubemusic', 'plex']) {
      const service = serviceFromArgv([`--service=${id}`]);
      assert.equal(service.id, id);
      assert.equal(service.partition, `persist:veylo-${id}`);
      assert.equal(service.identity, 'linux');
    }
  });

  it('opens Canal+ with its own session and Linux identity', () => {
    const service = serviceFromArgv(['--service=canalplus']);
    assert.equal(service.id, 'canalplus');
    assert.equal(service.partition, 'persist:veylo-canalplus');
    assert.equal(service.identity, 'linux');
  });

  it('opens Rakuten Viki with its own session and a Windows identity', () => {
    const service = serviceFromArgv(['--service=viki']);
    assert.equal(service.id, 'viki');
    assert.equal(service.partition, 'persist:veylo-viki');
    assert.equal(service.identity, 'windows');
  });

  it('opens KOCOWA+ with its own session and Linux identity', () => {
    const service = serviceFromArgv(['--service=kocowa']);
    assert.equal(service.id, 'kocowa');
    assert.equal(service.partition, 'persist:veylo-kocowa');
    assert.equal(service.identity, 'linux');
  });

  it('opens Youku with its own session and Linux identity', () => {
    const service = serviceFromArgv(['--service=youku']);
    assert.equal(service.id, 'youku');
    assert.equal(service.partition, 'persist:veylo-youku');
    assert.equal(service.identity, 'linux');
  });

  it('opens Bilibili with its own session and Linux identity', () => {
    const service = serviceFromArgv(['--service=bilibili']);
    assert.equal(service.id, 'bilibili');
    assert.equal(service.partition, 'persist:veylo-bilibili');
    assert.equal(service.identity, 'linux');
  });

  it('opens sweet.tv with its own session and Linux identity', () => {
    const service = serviceFromArgv(['--service=sweettv']);
    assert.equal(service.id, 'sweettv');
    assert.equal(service.partition, 'persist:veylo-sweettv');
    assert.equal(service.identity, 'linux');
  });

  it('opens Kanopy with its own session and Linux identity', () => {
    const service = serviceFromArgv(['--service=kanopy']);
    assert.equal(service.id, 'kanopy');
    assert.equal(service.partition, 'persist:veylo-kanopy');
    assert.equal(service.identity, 'linux');
  });

  it('opens Stremio with its own session and Linux identity', () => {
    const service = serviceFromArgv(['--service=stremio']);
    assert.equal(service.id, 'stremio');
    assert.equal(service.partition, 'persist:veylo-stremio');
    assert.equal(service.identity, 'linux');
  });
});

describe('regional availability', () => {
  it('uses the published YouTube Music regions and hides it when unknown', () => {
    const ids = visibleServices(null).map((service) => service.id);
    for (const id of ['youtube', 'plex']) assert.ok(ids.includes(id));
    assert.ok(!ids.includes('youtubemusic'));
    const music = getService('youtubemusic');
    assert.equal(availableInRegion(music, 'HU'), true);
    assert.equal(availableInRegion(music, 'US'), true);
    assert.equal(availableInRegion(music, 'RU'), false);
    assert.equal(availableInRegion(music, 'ZZ'), false);
  });
  it('gives restricted services a list of valid country codes', () => {
    for (const service of SERVICES.filter((entry) => entry.availableIn)) {
      assert.ok(service.availableIn.length > 0, service.id);
      for (const code of service.availableIn) {
        assert.match(code, /^[A-Z]{2}$/, `${service.id}: ${code}`);
      }
      assert.equal(new Set(service.availableIn).size, service.availableIn.length, service.id);
    }
  });

  it('offers an unrestricted service everywhere, including an unknown region', () => {
    const netflix = getService('netflix');
    assert.equal(netflix.availableIn, undefined);
    assert.equal(availableInRegion(netflix, 'HU'), true);
    assert.equal(availableInRegion(netflix, null), true);
  });

  it('offers Youku without a country filter', () => {
    const youku = getService('youku');
    assert.equal(youku.availableIn, undefined);
    for (const code of ['HU', 'US', 'CN', 'GB', 'BR', 'AU']) {
      assert.equal(availableInRegion(youku, code), true, code);
    }
    assert.equal(availableInRegion(youku, null), true);
  });

  it('offers Bilibili without a country filter', () => {
    const bilibili = getService('bilibili');
    assert.equal(bilibili.availableIn, undefined);
    for (const code of ['HU', 'US', 'CN', 'GB', 'JP', 'TW']) {
      assert.equal(availableInRegion(bilibili, code), true, code);
    }
    assert.equal(availableInRegion(bilibili, null), true);
  });

  it('offers sweet.tv only in its published storefront markets', () => {
    const sweettv = getService('sweettv');
    for (const code of ['HU', 'SK', 'CZ', 'PL', 'RO', 'BG', 'UA', 'RS', 'HR', 'SI', 'ME', 'MK', 'AL', 'BA', 'EE', 'LV', 'LT', 'GR', 'CY']) {
      assert.equal(availableInRegion(sweettv, code), true, code);
    }
    for (const code of ['US', 'GB', 'DE', 'FR', 'AT', 'IT', 'ES', 'TR', 'RU', 'MD']) {
      assert.equal(availableInRegion(sweettv, code), false, code);
    }
    assert.equal(availableInRegion(sweettv, null), false);
  });

  it('offers Kanopy without a country filter', () => {
    const kanopy = getService('kanopy');
    assert.equal(kanopy.availableIn, undefined);
    for (const code of ['HU', 'US', 'CA', 'GB', 'AU', 'NZ', 'SG', 'HK', 'DE']) {
      assert.equal(availableInRegion(kanopy, code), true, code);
    }
    assert.equal(availableInRegion(kanopy, null), true);
  });

  it('offers Stremio without a country filter', () => {
    const stremio = getService('stremio');
    assert.equal(stremio.availableIn, undefined);
    for (const code of ['HU', 'US', 'CA', 'GB', 'AU', 'DE', 'BR', 'IN']) {
      assert.equal(availableInRegion(stremio, code), true, code);
    }
    assert.equal(availableInRegion(stremio, null), true);
  });

  it('offers a restricted service only in its own countries', () => {
    const skyshowtime = getService('skyshowtime');
    assert.equal(availableInRegion(skyshowtime, 'HU'), true);
    assert.equal(availableInRegion(skyshowtime, 'US'), false);
    assert.equal(availableInRegion(skyshowtime, null), false);
  });

  it('hides the geo-restricted services when the region is unknown', () => {
    const ids = visibleServices(null).map((service) => service.id);
    assert.ok(ids.includes('netflix'));
    assert.ok(!ids.includes('skyshowtime'));
    assert.ok(!ids.includes('plutotv'));
    assert.ok(!ids.includes('tubi'));
    assert.ok(!ids.includes('peacock'));
    assert.ok(!ids.includes('paramountplus'));
    assert.ok(!ids.includes('canalplus'));
    assert.ok(!ids.includes('kocowa'));
    assert.ok(ids.includes('youku'));
    assert.ok(ids.includes('bilibili'));
    assert.ok(ids.includes('kanopy'));
    assert.ok(ids.includes('stremio'));
    assert.ok(!ids.includes('sweettv'));
  });

  it('keeps the registry order and filters per country', () => {
    const restricted = SERVICES.filter((s) => s.availableIn).map((s) => s.id);

    const us = visibleServices('US').map((service) => service.id);
    assert.deepEqual(
      us,
      SERVICES.filter((s) => !['skyshowtime', 'canalplus', 'sweettv'].includes(s.id)).map((s) => s.id),
    );
    assert.ok(us.includes('peacock'));
    assert.ok(us.includes('plutotv'));

    const hu = visibleServices('HU').map((service) => service.id);
    assert.ok(hu.includes('paramountplus'));
    assert.ok(hu.includes('skyshowtime'));
    assert.ok(hu.includes('canalplus'));
    assert.ok(hu.includes('sweettv'));
    assert.ok(hu.includes('kanopy'));
    assert.ok(hu.includes('stremio'));
    assert.ok(!hu.includes('peacock'));
    assert.ok(!hu.includes('plutotv'));
    assert.ok(!hu.includes('tubi'));
    assert.ok(hu.length < SERVICES.length);

    const fr = visibleServices('FR').map((service) => service.id);
    assert.ok(fr.includes('canalplus'));

    for (const id of restricted) {
      assert.ok(!visibleServices('ZZ').some((s) => s.id === id), id);
    }
  });

  it('offers Canal+ in its rollout markets and hides it elsewhere', () => {
    const canal = getService('canalplus');
    for (const code of ['FR', 'PL', 'CH', 'HU', 'CZ', 'SK', 'SN', 'RE', 'VN']) {
      assert.equal(availableInRegion(canal, code), true, code);
    }
    for (const code of ['US', 'GB', 'DE', 'AT', 'BE', 'IT', 'ES', 'NL']) {
      assert.equal(availableInRegion(canal, code), false, code);
    }
    assert.equal(availableInRegion(canal, null), false);
  });

  it('offers Rakuten Viki in most countries but not when the region is unknown', () => {
    const viki = getService('viki');
    for (const code of ['US', 'GB', 'HU', 'FR', 'BR', 'IN', 'JP', 'AU', 'ZA']) {
      assert.equal(availableInRegion(viki, code), true, code);
    }
    assert.equal(availableInRegion(viki, null), false);
  });

  it('offers KOCOWA+ in the Americas, Europe and Oceania only', () => {
    const kocowa = getService('kocowa');
    for (const code of ['US', 'CA', 'BR', 'MX', 'HU', 'GB', 'DE', 'FR', 'PL', 'AU', 'NZ']) {
      assert.equal(availableInRegion(kocowa, code), true, code);
    }
    for (const code of ['KR', 'JP', 'CN', 'IN', 'ZA', 'EG', 'RU', 'TR']) {
      assert.equal(availableInRegion(kocowa, code), false, code);
    }
    assert.equal(availableInRegion(kocowa, null), false);
  });
});
