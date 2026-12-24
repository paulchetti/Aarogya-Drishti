import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../context/LanguageContext';
import SampleAiTest from '../components/common/SampleAiTest';
import { analyzeSample } from '../services/sampleAi';

vi.mock('../services/sampleAi', () => ({ analyzeSample: vi.fn() }));

const result = { prediction: 'dim', width: 640, height: 480 };
const lowLight = [/Low light/i, { selector: ':not(option)' }];
const trigger = { name: 'Test AI on samples' };
const dialog = () => within(screen.getByRole('dialog', { name: 'Sample AI test' }));
const run = () => dialog().getByRole('button', { name: 'Run sample analysis' });
const photo = () => dialog().getByRole('combobox', { name: 'Sample photo' });
const condition = () => dialog().getByRole('combobox', { name: 'Photo condition' });
const submit = vi.fn(event => event.preventDefault());

function setup(designation) {
  const user = userEvent.setup();
  render(
    <LanguageProvider>
      <form onSubmit={submit}>
        <SampleAiTest designation={designation} />
      </form>
    </LanguageProvider>
  );
  return user;
}

beforeEach(() => {
  localStorage.setItem('aarogya_language', 'en');
  vi.stubGlobal('fetch', vi.fn());
  analyzeSample.mockReset().mockResolvedValue(result);
  submit.mockClear();
});

afterEach(() => {
  try {
    expect(fetch).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    localStorage.removeItem('aarogya_language');
  }
});

it.each(['phc_officer', 'anm', 'specialist'])('offers sample testing to %s', designation => {
  setup(designation);
  expect(screen.getByRole('button', trigger)).toBeEnabled();
});

it.each(['citizen', 'system_admin', 'collector', 'diagnostic_center', 'diagnostic_centre',
  'lab', 'district_admin', 'district', '', undefined])('hides sample testing for %s', designation => {
  setup(designation);
  expect(screen.queryByRole('button', trigger)).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(analyzeSample).not.toHaveBeenCalled();
});

it('runs only the selected bundled sample and condition and clears the result on changes or close', async () => {
  const user = setup('phc_officer');
  await user.click(screen.getByRole('button', trigger));
  expect(document.querySelector('input[type="file"]')).toBeNull();
  expect(Array.from(photo().options, option => option.value).sort()).toEqual(['buccal', 'normal', 'tongue']);
  expect(Array.from(condition().options, option => option.value).sort()).toEqual(['blur', 'bright', 'dim', 'original']);
  await user.selectOptions(photo(), 'tongue');
  await user.selectOptions(condition(), 'dim');
  expect(analyzeSample).not.toHaveBeenCalled();
  await user.click(run());
  expect(await dialog().findByText(...lowLight)).toBeVisible();
  expect(analyzeSample.mock.calls).toEqual([['tongue', 'dim']]);

  await user.selectOptions(photo(), 'normal');
  expect(dialog().queryByText(...lowLight)).toBeNull();
  await user.click(run());
  expect(await dialog().findByText(...lowLight)).toBeVisible();
  await user.selectOptions(condition(), 'blur');
  expect(dialog().queryByText(...lowLight)).toBeNull();
  await user.click(run());
  expect(await dialog().findByText(...lowLight)).toBeVisible();
  expect(analyzeSample.mock.calls).toEqual([['tongue', 'dim'], ['normal', 'dim'], ['normal', 'blur']]);
  await user.click(dialog().getByRole('button', { name: 'Close sample test' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(screen.getByRole('button', trigger));
  expect(dialog().queryByText(...lowLight)).toBeNull();
});

it('ignores a stale prediction when the sample changes during analysis', async () => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  analyzeSample.mockReturnValueOnce(pending);
  const user = setup('anm');
  await user.click(screen.getByRole('button', trigger));
  await user.selectOptions(photo(), 'buccal');
  await user.selectOptions(condition(), 'original');
  await user.click(run());
  expect(analyzeSample.mock.calls).toEqual([['buccal', 'original']]);
  expect(photo()).toBeEnabled();
  fireEvent.change(photo(), { target: { value: 'tongue' } });
  await act(async () => {
    finish(result);
    await pending;
  });
  expect(photo()).toHaveValue('tongue');
  expect(dialog().queryByText(...lowLight)).toBeNull();
  expect(run()).toBeEnabled();
});
