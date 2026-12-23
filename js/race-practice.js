'use strict';

// Practice is entirely on this screen: no storage, requests, timer, or score.
document.addEventListener('click', event => {
  const button = event.target.closest('button[data-practice-answer], button[data-practice-skip]');
  const card = button?.closest('details[data-station-practice], [data-vault-rehearsal-round]');
  if (!card) return;
  const feedback = card.querySelector('[data-practice-feedback]');
  const choices = card.querySelectorAll('button[data-practice-answer]');
  if (button.hasAttribute('data-practice-skip')) {
    for (const option of choices) option.setAttribute('aria-pressed', 'false');
    for (const output of card.querySelectorAll('[data-practice-feedback]')) output.textContent = '';
    const readback = card.querySelector('#relay-readback');
    if (readback) readback.open = false;
    card.open = false;
    card.querySelector('summary').focus();
    return;
  }
  for (const option of choices) option.setAttribute('aria-pressed', String(option === button));
  feedback.textContent = button.dataset.practiceReason || (button.dataset.practiceAnswer === 'true'
    ? 'נכון. הסבירו לקבוצה למה.'
    : 'עוד ניסיון? חזרו לרמזים ובדקו את הבחירה.');
});
