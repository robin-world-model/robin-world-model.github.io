// Native image triplets from the project's qualitative figures. The depth images
// are visualizations only. Crop rectangles locate the RGB frame on the
// full map grid for the illustrative point cloud. They do not change the files.
window.RobinGeometryExamples = [
  // robin_vis.pdf, 3D Geometry (RGB / inverse depth / surface normals)
  ["library",   "Library aisle",   "depth",   "depth"],   // 106 / 107 / 108
  ["racer",     "Race track",      "depth",   "rgb"],     // 102 / 103 / 104
  ["courtyard", "Courtyard",       "normals", "rgb"],     // 110 / 111 / 112
  ["dining",    "Dining room",     "depth",   "normals"], // 121 / 118 / 119
  ["terrace",   "Outdoor kitchen", "normals", "rgb"],     // 114 / 115 / 116
  // robin_vis.pdf, geometry generated for spatial reasoning
  ["train",     "Train straps",    "depth",   "normals"], // 30 / 44 / 33
  ["desk",      "Study desk",      "normals", "depth"],   // 34 / 41 / 35
  ["camcorder", "Camcorder",       "depth",   "normals"], // 36 / 42 / 37
  // reasoning_gallery_orig_times_v4.pdf, BLINK spatial relation
  ["cats",      "Two cats",        "normals", "rgb"]      // 64 / 66 / 67
].map(([id, title, mode, thumbnail], index) => {
  const file = key => "static/img/geometry/" + id + "-" + key + ".jpg";
  const crop = { racer: [8,16,656,352], dining: [9,6,652,378] }[id];
  return { index, id, title, mode, crop, thumb:file(thumbnail), rgb:file("rgb"),
    depth:file("depth"), normals:file("normals") };
});
