import {layoutForced,manySources,sourceFailed,sourceFormat,sourcesMissing,badIdx,badKey,badLocus,cytobandNone,cytobandRead,cytobandRow,idxHtml,manyHighlights,namesAlone,namesUnavailable,unknownLocus,type Msg} from './msg';
/** Every browser-side message of releases 2a and 2b, for the audit; the worker does not import this file. */
export const MSG:Record<string,(...a:any[])=>Msg>={badIdx,idxHtml,namesUnavailable,namesAlone,badKey,badLocus,manyHighlights,unknownLocus,cytobandRow,cytobandRead,cytobandNone,manySources,sourceFormat,layoutForced,sourceFailed,sourcesMissing};
