/* Horse racing scratches & program changes table.
   Reads the JSON published by the scratches Lambda and fills #scratches-changes. */
(function () {
  var DEFAULT_URL = 'https://json.offtrackbetting.com/scratches/v1/latest.json';
  var STALE_MS = 30 * 60 * 1000;
  var TIMEOUT_MS = 15000;
  var HEADER_OFFSET = '100px'; // the fixed site header is up to 90px tall on phones
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function cell(tag, text, className, span) {
    var node = el(tag, className, text);
    if (span) node.colSpan = span;
    return node;
  }

  function row(cells, className) {
    var tr = el('tr', className);
    cells.forEach(function (c) { tr.appendChild(c); });
    return tr;
  }

  // race_date is a plain date, so avoid Date(), which would apply a timezone.
  function formatDate(isoDate) {
    var parts = isoDate.split('-');
    return MONTHS[parts[1] - 1] + ' ' + Number(parts[2]);
  }

  // changed_at is already Eastern wall-clock time.
  function formatTime(iso) {
    var match = /T(\d\d):(\d\d)/.exec(iso || '');
    if (!match) return '';
    var hour = Number(match[1]);
    return (hour % 12 || 12) + ':' + match[2] + (hour < 12 ? ' AM' : ' PM') + ' ET';
  }

  function formatUpdated(date) {
    return date.toLocaleString('en-US', {
      timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
    }) + ' ET';
  }

  function describeChange(change) {
    if (change['new'] === null || change['new'] === 'Y') return change.type;
    return change.type + ' - ' + (change['new'] === 'N' ? 'No' : change['new']);
  }

  function describeWager(wager) {
    if (wager.old === 'N' && wager['new'] === 'Y') return wager.type + ' wagering added';
    if (wager.old === 'Y' && wager['new'] === 'N') return wager.type + ' wagering cancelled';
    return wager.type + ' wagering changed';
  }

  function timeCell(iso) {
    return cell('td', formatTime(iso), 'text-end text-nowrap');
  }

  function horseRows(horse) {
    var lines = horse.changes.map(function (change) {
      return { text: describeChange(change), at: change.changed_at };
    });
    if (horse.scratch) {
      lines.unshift({
        text: 'Scratched' + (horse.scratch.reason ? ' - ' + horse.scratch.reason : ''),
        at: horse.scratch.changed_at,
        strong: true
      });
    }
    return lines.map(function (line, index) {
      var first = index === 0;
      return row([
        cell('td', first ? '#' + horse.program_number : '', 'text-end text-nowrap'),
        cell('td', first ? horse.name : ''),
        cell('td', line.text, line.strong ? 'fw-bold' : ''),
        timeCell(line.at)
      ]);
    });
  }

  function raceBody(race) {
    var body = el('tbody');
    body.appendChild(row([
      cell('th', 'Race ' + race.number, '', 2),
      cell('th', 'Changes'),
      cell('th', 'Time Posted', 'text-end text-nowrap')
    ], 'table-secondary'));
    race.changes.forEach(function (change) {
      body.appendChild(row([cell('td', describeChange(change), '', 3), timeCell(change.changed_at)]));
    });
    race.wagers.forEach(function (wager) {
      body.appendChild(row([cell('td', describeWager(wager), '', 3), timeCell(wager.changed_at)]));
    });
    race.horses.forEach(function (horse) {
      horseRows(horse).forEach(function (tr) { body.appendChild(tr); });
    });
    return body;
  }

  function trackId(track) {
    return 'track-' + track.code;
  }

  function trackLinks(tracks) {
    var nav = el('nav', 'd-flex flex-wrap gap-2 mb-4');
    nav.setAttribute('aria-label', 'Jump to a track');
    tracks.forEach(function (track) {
      var link = el('a', 'btn btn-sm btn-blue', track.name);
      link.href = '#' + encodeURIComponent(trackId(track));
      nav.appendChild(link);
    });
    return nav;
  }

  function trackSection(track) {
    var section = el('section');
    section.id = trackId(track);
    section.style.scrollMarginTop = HEADER_OFFSET;
    section.appendChild(el('h3', '', track.name + ' (' + track.code + ')'));
    var wrapper = el('div', 'table-responsive');
    var table = el('table', 'table table-sm table-bordered');
    track.races.forEach(function (race) { table.appendChild(raceBody(race)); });
    wrapper.appendChild(table);
    section.appendChild(wrapper);
    return section;
  }

  function showStatus(container, text, className) {
    var status = container.querySelector('[data-scratches-status]');
    status.className = className || '';
    status.textContent = text;
  }

  function render(container, data) {
    var content = document.createDocumentFragment();
    if (data.tracks.length > 1) content.appendChild(trackLinks(data.tracks));
    data.tracks.forEach(function (track) { content.appendChild(trackSection(track)); });

    var updated = new Date(data.generated_at);
    var stale = !(Date.now() - updated.getTime() <= STALE_MS);
    var message = 'Last updated ' + formatUpdated(updated) + '.';
    if (stale) message = 'This information may be out of date. ' + message;
    if (!data.tracks.length) message = 'No scratches or changes have been reported. ' + message;

    container.querySelector('[data-scratches-date]').textContent = ' - ' + formatDate(data.race_date);
    container.querySelector('[data-scratches-content]').replaceChildren(content);
    showStatus(container, message, stale ? 'alert alert-warning' : '');
  }

  function load(container) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);

    fetch(container.dataset.src || DEFAULT_URL, { signal: controller.signal })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .then(function (data) { render(container, data); })
      .catch(function (error) {
        console.error('Scratches could not be loaded:', error);
        showStatus(container,
          'Scratches and changes are unavailable right now. Please try again in a few minutes.',
          'alert alert-warning');
      })
      .finally(function () { clearTimeout(timer); });
  }

  function start() {
    var container = document.getElementById('scratches-changes');
    if (container) load(container);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
