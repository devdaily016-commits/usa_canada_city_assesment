# Tables

The main `geoname` table from [geonames.org](https://download.geonames.org/export/dump/) has the following fields. The field names match the header row of `cities_canada-usa.tsv`.

```
id          : integer id of record in geonames database
name        : name of geographical point (utf8) varchar(200)
ascii       : name of geographical point in plain ascii characters, varchar(200)
alt_name    : alternatenames, comma separated varchar(5000)
lat         : latitude in decimal degrees (wgs84)
long        : longitude in decimal degrees (wgs84)
feat_class  : see http://www.geonames.org/export/codes.html, char(1)
feat_code   : see http://www.geonames.org/export/codes.html, varchar(10)
country     : ISO-3166 2-letter country code, 2 characters
cc2         : alternate country codes, comma separated, ISO-3166 2-letter country code, 60 characters
admin1      : fipscode (subject to change to iso code), see file admin1Codes.txt for display
              names of this code; varchar(20)
admin2      : code for the second administrative division, a county in the US, see file admin2Codes.txt; varchar(80)
admin3      : code for third level administrative division, varchar(20)
admin4      : code for fourth level administrative division, varchar(20)
population  : bigint (8 byte int)
elevation   : in meters, integer
dem         : digital elevation model, srtm3 or gtopo30, average elevation of 3''x3'' (ca 90mx90m) or 30''x30''
              (ca 900mx900m) area in meters, integer. srtm processed by cgiar/ciat.
tz          : the timezone id (see file timeZone.txt) varchar(40)
modified_at : date of last modification in yyyy-MM-dd format
```

The files `admin1Codes.txt`, `admin2Codes.txt` and `timeZone.txt` are available at [download.geonames.org](https://download.geonames.org/export/dump/).
