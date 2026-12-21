# Training Pro character renderer
Source assets: andrewRowlinson/soccerviewer at a87151b974b793d5ea9fb9163c9f4c297b0d0aa8. The human model uses MakeHuman CC0 assets; the selected motion clips come from GameplayFootball as distributed with Google Research Football (Unlicense). Model fitting, atlas and stride helpers are adapted from SoccerViewer under MIT. See the included notices. No tracking dataset or EA assets are included.

The GLBs are local to the Academy deployment. The runtime only loads when the training board opens. Playback and editor placement use the existing Training Pro plan; no exercise data is uploaded or changed by the renderer. The editor uses model screen sizing for readability, independently of physical scale in playback.
