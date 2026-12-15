// /film and /ar/film: chapter and transcript timestamps seek the video. (No inline script: the CSP only allows 'self'.)
(function () {
  var v = document.getElementById('film')
  if (!v) return
  function seek(t) { try { v.currentTime = t; v.play() } catch (e) { /* not ready */ } }
  document.querySelectorAll('a[data-t]').forEach(function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); seek(parseFloat(a.getAttribute('data-t'))); v.scrollIntoView({ behavior: 'smooth', block: 'center' }) })
  })
  var m = /#t=(\d+(\.\d+)?)/.exec(location.hash)
  if (m) v.addEventListener('loadedmetadata', function () { v.currentTime = parseFloat(m[1]) }, { once: true })
})()
