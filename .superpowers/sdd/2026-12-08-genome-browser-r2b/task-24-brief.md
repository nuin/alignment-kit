### Task 24: Whole-pixel columns (controller task, after Task 10)

The Task 9 review found that `cols` in `src/browser/pane.ts` gives fractional lefts and widths (871 px at 2 regions gives left 439.5; 870 px at 3 regions gives width 284.667). Every column after the first then draws through a fractional translate, so 1 px lines blur at pixel ratio 1. The controller ruled: columns sit on whole pixels.

**Files:** `src/browser/pane.ts` (`cols`), `tests/browser-pane.test.ts`, and any test that pins a fractional column position (find with grep for 284.6, 292.6, 585.3, 439.5).

- `cols(W,n)`: `w=Math.floor((W-GAP*(n-1))/n)`; column i has `left=i*(w+GAP)` and width `w`, except the last column, whose width is `W-left` so the columns end at W. `n=1` gives `[{left:0,width:W}]`, as now.
- Tests: `cols(870,1)` is `[{left:0,width:870}]`; `cols(870,3)` gives lefts 0, 292, 584 and widths 284, 284, 286; `cols(871,2)` gives lefts 0, 439 and widths 431, 432; `cols(250,3)` gives lefts 0, 86, 172 and widths 78, 78, 78; every left and width is an integer for W from 200 to 2,000 and n from 1 to 8.
- Callers keep working: `x(e,p)`, `width(p)`, the draw translate and the header cells read `cols`. Fix any caller that assumed equal widths.
- Gate: focused tests, full `npm test`, `npm run check`, `npm run build` and the Node 22 size commands. No share: keep it to a few bytes and give any overrun in the commit body.
