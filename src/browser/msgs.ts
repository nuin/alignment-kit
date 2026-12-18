import {badIdx,badKey,badLocus,cytobandNone,cytobandRead,cytobandRow,idxHtml,manyHighlights,metaLine,metaRead,modsBad,modsCut,namesAlone,namesUnavailable,unknownLocus,type Msg} from './msg';
/** Every browser-side message, for the audit; the worker does not import this file. */
export const MSG:Record<string,(...a:any[])=>Msg>={badIdx,idxHtml,namesUnavailable,namesAlone,badKey,badLocus,manyHighlights,unknownLocus,cytobandRow,cytobandRead,cytobandNone,metaRead,metaLine,modsCut,modsBad};
