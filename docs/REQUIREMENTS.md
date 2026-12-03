# Product requirements

Neuron Playground lets learners trace the effect of data, connections, and weights through a neural network.

| Workflow | Acceptance criteria | Coverage |
| --- | --- | --- |
| Explore a hosted preset | Load 1D, 2D, and 3D presets. Edit parameters and see the resulting node signals in the browser. | Hosted browser tests |
| Prepare a local dataset | Create or import rows. Assign numeric or categorical targets. Inspect data in Plot, Table, Histograms, and Compare. | Local browser tests |
| Edit a network | Select and move nodes and layers. Edit connections and neuron parameters. See plots update after each change. | Graph unit tests and browser tests |
| Inspect a prediction | Pick a plot point or dataset row. Show the same probe values in Inspector and Evaluate. | Browser tests |
| Train and compare | Train on CPU or compatible CUDA hardware. Pause, edit parameters, resume, and inspect live signals and loss. | Backend and browser tests |
| Save work | Save and reopen a named file with its graph, datasets, settings, and retained results. Preserve conflicting files. | File API and browser tests |
| Run locally | Install locked dependencies with uv and npm. Start, stop, restart, and inspect the server from the terminal. | Lifecycle tests and clean Linux setup |
| Verify supported platforms | Run the manual Checks workflow for Linux and Windows before a tagged release. | GitHub Actions |

The [user guide](../README.md) shows the main journey. The [development guide](DEVELOPMENT.md) lists the checks and test commands.
