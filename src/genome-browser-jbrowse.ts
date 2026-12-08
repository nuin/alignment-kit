/**
 * The JBrowse 2 config importer: `fromJBrowseConfig` turns a `config.json` into a `BrowserConfig` and lists every part it skips. It uses no DOM or Node API.
 */
export {fromJBrowseConfig,orderConfig,SKIP} from './browser/jbrowse';
export type {Skip} from './browser/jbrowse';
