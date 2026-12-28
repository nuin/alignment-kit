import type {TrackData} from './data/types';
import type {Band} from './draw/util';
import type {View} from './nav';
import type {GtCols} from './draw/genotypes';
import type {Drawn,DrawOpts,Hit} from './painter';
import type {Held} from './track-view';
/** The gap between 2 columns and the least width of a column, in px. */
const GAP=8,COL_MIN=100;
/** The most regions the browser shows side by side. */
export const PANES_MAX=8;
/** What one track holds for one pane: the window of data it has and the one it asked for, and what its last drawing left. */
export interface Cell{data?:TrackData;held?:Held;pending?:Held;
  /** The number of the newest fetch; a result of an older one is dropped. */
  job:number;loading:boolean;
  /** Bytes read and bytes planned of the running fetch; a total of 0 is unknown. */
  progress:[number,number];
  /** `Load anyway` was pressed and the view has not been back inside the visibility window. */
  forced:boolean;
  /** The view an alignment result came back for with `zoom` set. */
  capped?:string;
  /** The clickable boxes of the last drawing, in column coordinates. */
  hits:Hit[];
  /** The data of the last drawing, for the export figure; absent when the track drew a message or nothing. */
  last?:TrackData;
  /** The arcs of the last drawing: the classes drawn, the count drawn and the count left out. */
  arcs?:Drawn['arcs'];
  /** The sample cells were dropped under the cap of the track, until the next arrival. */
  cut?:true;
  /** The candidate lists of the last drawing's sample matrix. */
  gt?:GtCols;
  /** The options of the last drawing of this cell. */
  drawn?:DrawOpts;
  /** The key of the item drawn with the selection outline, and of a read's mate in view. */
  selected?:string;mate?:string;
  /** The highlighted regions on the contig in view, drawn under the data and on a canvas without data. */
  bands?:Band[];
  /** The rows the last drawing left out under the track's height. */
  hidden:number}
export const cell=():Cell=>({job:0,loading:false,progress:[0,0],forced:false,hits:[],hidden:0});
/** One window on the genome: its view, its center line and the tag of that line. `head` is its header cell and `name` the token it was opened from. */
export interface Pane{view:View;center:HTMLElement;tag:HTMLElement;head?:HTMLElement;name?:string}
/** The left edge and width in px of each of `n` columns in `W` px, 8 px apart. */
export const cols=(W:number,n:number):{left:number;width:number}[]=>{const w=(W-GAP*(n-1))/n|0;return Array.from({length:n},(_,i)=>({left:i*(w+GAP),width:i<n-1?w:W-i*(w+GAP)}));};
/** The least width in px that holds `n` columns. */
export const need=(n:number):number=>n*COL_MIN+(n-1)*GAP;
