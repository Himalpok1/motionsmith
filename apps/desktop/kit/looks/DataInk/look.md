title: Data ink
summary: Editorial charts that make one point
group: Graphic
best: Reports, news, numbers people should trust
try: Make a 12 second chart of the three highest mountains: Everest 8,849 m, K2 8,611 m, Kangchenjunga 8,586 m. The point is how close second and third are.

A chart from a careful newspaper graphics desk. The chart makes one point, and the headline states that point in words.
Colour: white or #faf7f0 paper, ink #1c1c1c, greys for context, one accent #d9480f only for the data that matters.
Type: headline in Playfair Display 700 at 84 to 96px, labels in Inter 400 at 32 to 36px. Label lines directly instead of using a legend.
Chart: no box, no heavy gridlines, zero baseline for bars, thin axis only where needed. Real values only. Ask the user for data, never invent figures. Add a source line only when the user names the source.
Motion: headline first, then context in grey, then the accent series draws on over 1.2 to 1.8s with a number counting along its tip. Finish with one annotation. Hold the final chart for 2 seconds or more so it can be read.

Run `looks show DataInk` first: it prints how this look moves, with code. A working example is in the studio kit at looks/DataInk/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
