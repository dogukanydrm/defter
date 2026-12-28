# Defter

Defter, bağlantı kesildiğinde de yazmaya devam edebildiğiniz kişisel bir not uygulaması. Değişiklikler önce tarayıcıya kaydedilir. Bağlantı geldiğinde diğer cihazlara aktarılır. Önceki sürümleri inceleyebilir ve bir cihazdaki notları yedekleyebilirsiniz.

[English](README.md) · [Kurulum ayrıntıları](docs/setup.md) · [Eşitleme ve kurtarma](docs/architecture.md)

![Örnek İstanbul rotasının masaüstü görünümü](docs/desktop.png)

## Windows üzerinde deneyin

Node 24.22.1 veya daha yeni bir 24.x sürümü, npm ve Python 3.12 gerekir. Projenin ana klasöründe PowerShell açın.

~~~powershell
npm ci
npm run build
py -3.12 -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.lock.txt
backend/.venv/Scripts/python.exe backend/demo.py
~~~

Terminalde görünen yerel adresi yeni bir gizli tarayıcı penceresinde açın. **Giriş yap** düğmesine basın. Terminaldeki kullanıcı adı ve geçici parolayla oturum açın. İlk eşitlemenin tamamlanmasını bekleyin.

**A day in Istanbul** notunu açın. Bir bölüm başlığını katlayın. Tarayıcıyı çevrimdışı duruma getirip notu düzenleyin. Yeniden bağlandığınızda başka bir tarayıcı profilinde aynı adrese gidin ve aynı hesapla notu kontrol edin. **Geçmiş** ile değişiklikleri inceleyin.

Ctrl+C ile demoyu kapatın. Geçici SQLite veritabanı normal kapanışta kaldırılır. Tarayıcıdaki veriler ayrı tutulur. Tüm gizli pencereleri kapatın ve demoda yalnızca örnek veri kullanın.

## Mobil görünüm

<img src="docs/mobile.png" alt="Telefonda örnek gezi notu ve biçimlendirme araçları" width="320">

Bu sürümde canlı sunucu erişimi, dış bildirim servisi veya Office dönüştürme hizmeti yapılandırılmamıştır. Kalıcı kullanımda PostgreSQL ve ayrı yedekleme planı önerilir.
