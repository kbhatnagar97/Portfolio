# Where the planet's maps come from

All of them are public data from NASA, and the heights from METI and NASA, shrunk and saved again by `tools/earth-maps.py`.

| File | Made from |
|---|---|
| `day-*` | [Blue Marble Next Generation, December, with sea floor](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/december/world.topo.bathy.200412.3x21600x10800.jpg), NASA Earth Observatory |
| `night-*` | [Black Marble 2016](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_3km.jpg), NASA Earth Observatory |
| `clouds-*` | [Flat map with clouds, minus the same map without them](https://svs.gsfc.nasa.gov/3615), NASA Scientific Visualization Studio |
| `height-*` | ASTER global elevation, color index layer of [NASA GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api), turned back into heights with its own color table. ASTER GDEM is a product of METI and NASA |

`4k` is for laptops, `2k` for phones and for the small globes.
