// Curated places for the tour. The z^4 entries were found with
// tools/find-locations.mjs (entropy-guided descent plus Newton's method on
// component nuclei) and then named by eye.

export const LOCATIONS = {
  4: [
    { name: 'Whole set', cx: -0.234, cy: 0, zoom: 1.12 },
    { name: 'Western satellite', cx: -1.106577572617894, cy: 0.24848011351909963, zoom: 50 },
    { name: 'Southern satellite', cx: 0.6145378337346409, cy: -1.0644107512017131, zoom: 60 },
    { name: 'Western shore', cx: -0.7538417682421857, cy: -0.4349254782561129, zoom: 2760 },
    { name: 'Northern reef', cx: 0.3250539467872648, cy: 1.0687095455469393, zoom: 28200 },
    { name: 'Southern reef', cx: 0.297307314291733, cy: -1.090977837070704, zoom: 2.04e6 },
    { name: 'Eastern drift', cx: 0.7600246290488172, cy: -0.4317792169259249, zoom: 9.01e6 },
    { name: 'Northeastern drift', cx: 0.5916107066304941, cy: 1.0431463445294207, zoom: 9.02e6 },
    { name: 'Lower east', cx: 0.7656446572158737, cy: -0.8795781234625089, zoom: 3.54e7 },
    { name: 'Upper east', cx: 0.7979609915887583, cy: 0.8047581696673038, zoom: 1.22e8 },
    { name: 'Western antenna', cx: -1.1215855658438736, cy: -0.25168722239554653, zoom: 1.55e8 },
  ],
  2: [
    { name: 'Whole set', cx: -0.676, cy: 0, zoom: 1.19 },
    { name: 'Seahorse valley', cx: -0.743643887037151, cy: 0.13182590420533, zoom: 300 },
    { name: 'Elephant valley', cx: 0.2925, cy: 0.0149, zoom: 120 },
    { name: 'Satellite minibrot', cx: 0.35925922475800737, cy: 0.6425137371385423, zoom: 171 },
    { name: 'Double spiral', cx: -1.0750983619700873, cy: 0.24290321217317382, zoom: 6090 },
    { name: 'Seahorse tail', cx: -0.743643887037151, cy: 0.13182590420533, zoom: 1.2e9 },
    { name: 'Western antenna', cx: -1.1209197245248226, cy: -0.26033093626917797, zoom: 6e8 },
  ],
};
