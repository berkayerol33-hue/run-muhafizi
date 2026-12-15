# Son Mevzi: varlıklar ve lisanslar

Bu oyunda dışarıdan alınmış hiçbir model, doku, ses, animasyon ya da kod varlığı yoktur.
Tüm içerik oyunun kendi kaynak kodunda, çalışma anında üretilir:

| Alan | Dosya | Nasıl üretiliyor |
|---|---|---|
| Zombi bedenleri | body.js | Kodla kurulan tek parça, iskelete yumuşak ağırlıklarla bağlı ağ |
| Zombi derisi ve giysileri | zskin.js | Canvas üzerinde prosedürel boyama, normal ve pürüzlülük haritaları |
| Zombi animasyonları | zombie.js | Prosedürel yürüyüş, ters kinematik bacaklar, yay tabanlı isabet tepkileri, fiziğe benzer düşüşler |
| Silahlar ve lazer | guns.js, laser.js | Kodla kurulan modeller, canvas dokuları, gölgelendirici ile çizilen ışın |
| Kan, yara, parçalar | gore.js, tex.js | Prosedürel parçacıklar, decal atlası, deriye sarılan yara ağları |
| Ses | audio.js | Web Audio ile sentez (silah, zombi sesleri, ayak sesleri, ortam) |
| Sahne ve ışık | world.js, tex.js | Prosedürel geometri ve dokular |
| Arayüz | ui3d.js, index.html | Kod |

Kullanılan tek dış kütüphane: three.js (MIT lisansı, https://github.com/mrdoob/three.js/blob/dev/LICENSE).
Satış için three.js'nin MIT lisans metninin dağıtımla birlikte verilmesi yeterlidir.

Hiçbir mevcut oyunun karakteri, adı, görselleri ya da sesleri kopyalanmamıştır.
