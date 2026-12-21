(function () {
  try {
    var saved = window.localStorage.getItem('thirteenth-theme');
    document.documentElement.dataset.theme = saved === 'house' ? 'house' : 'midnight';
  } catch (error) {
    document.documentElement.dataset.theme = 'midnight';
  }
})();
