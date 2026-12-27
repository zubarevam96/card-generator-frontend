import { TestBed } from '@angular/core/testing';
import { LoggingService } from './logging.service';

describe('LoggingService', () => {
  let logging: LoggingService;
  const text = (module = 'app') => logging.getLogFiles(module).map(file => logging.getLogContent(file.id)).join('');

  beforeEach(() => {
    localStorage.clear();
    logging = TestBed.inject(LoggingService);
  });
  afterEach(() => vi.restoreAllMocks());

  it('writes entries up to the chosen level', () => {
    logging.log('app', 'info', 'shown');
    logging.log('app', 'debug', 'hidden');
    logging.setModuleLevel('app', 'debug');
    logging.log('app', 'debug', 'now shown', { a: 1 });
    expect(text()).toContain('"shown"');
    expect(text()).not.toContain('hidden');
    expect(text()).toContain('{"a":1}');
  });
  it('clears one module only', () => {
    logging.log('app', 'info', 'one');
    logging.log('exporting', 'info', 'two');
    logging.clearModuleLogs('app');
    expect(text('app')).toBe('');
    expect(text('exporting')).toContain('two');
  });
  it('survives data that cannot be written as JSON', () => {
    const loop: any = {};
    loop.self = loop;
    logging.log('app', 'info', 'loop', loop);
    expect(text()).toContain('[object Object]');
  });
  it('never throws when storage is full or its list is damaged', () => {
    localStorage.setItem('log-manifest-v1', '{broken');
    expect(() => logging.log('app', 'info', 'x')).not.toThrow();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(() => logging.log('app', 'info', 'y')).not.toThrow();
  });
  it('returns nothing for unknown modules and files', () => {
    expect(logging.getLogFiles('unknown')).toEqual([]);
    expect(logging.getLogContent('unknown')).toBe('');
    expect(() => logging.deleteLogFile('unknown', 'x')).not.toThrow();
  });
});
