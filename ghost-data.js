(function () {
  "use strict";
  // Pont autonome pour les pages Ghost ouvertes directement, sans page d'accueil parente.
  if (window !== window.parent) return;
  var racesPromise = null;
  var participantsCache = Object.create(null);

  function send(data) {
    try { window.postMessage(data, window.location.origin); }
    catch (error) { window.postMessage(data, "*"); }
  }
  async function getJson(url) {
    var response = await fetch(url, { method: "GET", credentials: "same-origin", cache: "no-store", headers: { "accept": "application/json" } });
    var data = await response.json();
    if (!response.ok) throw new Error(data && data.error ? data.error : "Chargement impossible.");
    return data;
  }
  function loadRaces(force) {
    if (force || !racesPromise) {
      racesPromise = getJson("/api/ghost-data?type=races").then(function (data) {
        return Array.isArray(data.races) ? data.races : [];
      }).catch(function (error) {
        racesPromise = null;
        throw error;
      });
    }
    return racesPromise;
  }
  async function sendRaces() {
    try {
      var races = await loadRaces(false);
      send({ type: "elo-ghost-virtual-races", races: races });
    } catch (error) {
      send({ type: "elo-ghost-virtual-races", races: [], error: String(error.message || error) });
    }
  }
  async function sendParticipants(request) {
    var raceId = String(request.raceId || "");
    var query = String(request.query || "");
    var requestId = request.requestId;
    var key = raceId + "|" + query.toLocaleLowerCase("fr");
    try {
      var data = participantsCache[key];
      if (!data) {
        var url = "/api/ghost-data?type=participants&raceId=" + encodeURIComponent(raceId) + "&query=" + encodeURIComponent(query);
        data = await getJson(url);
        participantsCache[key] = data;
      }
      send({
        type: "elo-ghost-virtual-race-data",
        raceId: raceId,
        requestId: requestId,
        totalParticipants: data.totalParticipants || 0,
        matchingCount: data.matchingCount || 0,
        participants: Array.isArray(data.participants) ? data.participants : [],
        distance: Number(data.distance) || 0
      });
    } catch (error) {
      send({ type: "elo-ghost-virtual-race-data", raceId: raceId, requestId: requestId, error: String(error.message || error) });
    }
  }
  window.addEventListener("message", function (event) {
    if (event.source !== window || !event.data) return;
    var request = event.data;
    if (request.type === "elo-ghost-request-virtual-races") {
      sendRaces();
    } else if (request.type === "elo-ghost-request-virtual-race") {
      sendParticipants(request);
    }
  });

  // Précharge uniquement la liste légère : aucun participant n'est envoyé avant le clic.
  loadRaces(false).catch(function () {});
})();
