document.addEventListener('DOMContentLoaded', () => {
    // Cek apakah OpenCV sudah siap
    const openCvScript = document.getElementById('opencv-js');
    openCvScript.onload = () => {
        if (cv.getBuildInformation) {
            console.log('OpenCV.js siap digunakan.');
            main(); // Jalankan aplikasi utama setelah OpenCV siap
        } else {
            console.error('Gagal memuat OpenCV.js');
        }
    };
    openCvScript.onerror = () => {
        console.error('Error saat memuat script OpenCV.js');
    };
});

function main() {
    // Seleksi Elemen DOM
    const sections = {
    input: document.getElementById('input-selection'),
    camera: document.getElementById('camera-view'),
    editor: document.getElementById('editor-view'),
    sessionGallery: document.getElementById('session-gallery-view'), // sudah ditambahkan
    result: document.getElementById('result-view'),
};
const buttons = {
    useCamera: document.getElementById('use-camera-btn'),
    upload: document.getElementById('upload-btn'),
    snap: document.getElementById('snap-btn'),
    cancelCamera: document.getElementById('cancel-camera-btn'),
    scan: document.getElementById('scan-btn'),
    cancelEdit: document.getElementById('cancel-edit-btn'),
    addMore: document.getElementById('add-more-btn'), // sudah ditambahkan
    finishPdf: document.getElementById('finish-pdf-btn'), // sudah ditambahkan
    scanNew: document.getElementById('scan-new-btn'),
};
const fileInput = document.getElementById('file-input');
const video = document.getElementById('video-feed');
const editorCanvas = document.getElementById('editor-canvas');
const resultCanvas = document.getElementById('result-canvas');
const downloadLink = document.getElementById('download-link');
const loader = document.getElementById('loader');
const filterControls = document.querySelector('.filter-controls');
const galleryThumbnails = document.getElementById('gallery-thumbnails'); // sudah ditambahkan

    // Variabel state
    let stream;
    let originalImage;
    let editorPoints = []; // [ {x, y}, {x, y}, {x, y}, {x, y} ]
    let draggingPoint = null;
	// Variabel state BARU
let scannedPages = []; // Array untuk menyimpan data URL setiap halaman

    // --- FUNGSI NAVIGASI ---
    function showSection(sectionName) {
        Object.values(sections).forEach(section => section.classList.remove('active'));
        sections[sectionName].classList.add('active');
    }

    function showLoader(show) {
        loader.style.display = show ? 'flex' : 'none';
    }

    // --- FUNGSI LOGIKA ---

    // Menggambar gambar dan titik-titik ke editor canvas
    function drawOnEditorCanvas() {
        if (!originalImage) return;

        const ctx = editorCanvas.getContext('2d');
        const canvasWidth = editorCanvas.clientWidth;
        const scale = canvasWidth / originalImage.width;
        editorCanvas.width = canvasWidth;
        editorCanvas.height = originalImage.height * scale;
        
        ctx.drawImage(originalImage, 0, 0, editorCanvas.width, editorCanvas.height);

        // Gambar polygon dan titik-titik
        if (editorPoints.length === 4) {
            ctx.strokeStyle = 'rgba(0, 255, 0, 0.8)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(editorPoints[0].x * scale, editorPoints[0].y * scale);
            for (let i = 1; i < 4; i++) {
                ctx.lineTo(editorPoints[i].x * scale, editorPoints[i].y * scale);
            }
            ctx.closePath();
            ctx.stroke();

            // Gambar titik-titik
            ctx.fillStyle = 'rgba(255, 0, 0, 0.9)';
            editorPoints.forEach(p => {
                ctx.beginPath();
                ctx.arc(p.x * scale, p.y * scale, 10, 0, 2 * Math.PI);
                ctx.fill();
            });
        }
    }

    // Deteksi otomatis sudut dokumen
    function autoDetectCorners(img) {
        let src = cv.imread(img);
        let gray = new cv.Mat();
        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
        let blurred = new cv.Mat();
        cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0);
        let canny = new cv.Mat();
        cv.Canny(blurred, canny, 75, 200);

        let contours = new cv.MatVector();
        let hierarchy = new cv.Mat();
        cv.findContours(canny, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

        // Cari kontur terbesar
        let maxArea = 0;
        let biggestContour = null;
        for (let i = 0; i < contours.size(); ++i) {
            let contour = contours.get(i);
            let area = cv.contourArea(contour, false);
            if (area > maxArea) {
                let peri = cv.arcLength(contour, true);
                let approx = new cv.Mat();
                cv.approxPolyDP(contour, approx, 0.02 * peri, true);
                if (approx.rows === 4) {
                    maxArea = area;
                    biggestContour = approx;
                }
            }
             contour.delete();
        }

        if (biggestContour) {
            editorPoints = [
                { x: biggestContour.data32S[0], y: biggestContour.data32S[1] },
                { x: biggestContour.data32S[2], y: biggestContour.data32S[3] },
                { x: biggestContour.data32S[4], y: biggestContour.data32S[5] },
                { x: biggestContour.data32S[6], y: biggestContour.data32S[7] },
            ];
            // Urutkan titik: TL, TR, BR, BL
            editorPoints.sort((a, b) => a.y - b.y);
            let top = editorPoints.slice(0, 2).sort((a,b) => a.x - b.x);
            let bottom = editorPoints.slice(2, 4).sort((a,b) => a.x - b.x);
            editorPoints = [...top, ...bottom.reverse()];

        } else {
            // Fallback jika tidak terdeteksi
            editorPoints = [
                { x: img.width * 0.1, y: img.height * 0.1 },
                { x: img.width * 0.9, y: img.height * 0.1 },
                { x: img.width * 0.9, y: img.height * 0.9 },
                { x: img.width * 0.1, y: img.height * 0.9 },
            ];
        }
        
        src.delete(); gray.delete(); blurred.delete(); canny.delete(); contours.delete(); hierarchy.delete();
    }
    
    // Fungsi untuk memproses gambar dan menampilkan di editor
    async function processAndShowInEditor(imageSrc) {
        showLoader(true);
        originalImage = new Image();
        originalImage.src = imageSrc;
        originalImage.onload = () => {
            autoDetectCorners(originalImage);
            drawOnEditorCanvas();
            showSection('editor');
            showLoader(false);
        };
    }

    // --- EVENT LISTENERS ---

    buttons.useCamera.onclick = async () => {
        try {
            stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
            video.srcObject = stream;
            video.play();
            showSection('camera');
        } catch (err) {
            console.error("Error mengakses kamera: ", err);
            alert("Tidak bisa mengakses kamera. Pastikan Anda memberikan izin.");
        }
    };
    
    buttons.cancelCamera.onclick = () => {
        stream.getTracks().forEach(track => track.stop());
        showSection('input');
    };

    buttons.snap.onclick = () => {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = video.videoWidth;
        tempCanvas.height = video.videoHeight;
        const ctx = tempCanvas.getContext('2d');
        ctx.drawImage(video, 0, 0, tempCanvas.width, tempCanvas.height);
        stream.getTracks().forEach(track => track.stop());
        processAndShowInEditor(tempCanvas.toDataURL('image/jpeg'));
    };
    
    buttons.upload.onclick = () => fileInput.click();
    fileInput.onchange = (e) => {
        if (e.target.files && e.target.files[0]) {
            const reader = new FileReader();
            reader.onload = (event) => {
                processAndShowInEditor(event.target.result);
            }
            reader.readAsDataURL(e.target.files[0]);
        }
    };

    buttons.cancelEdit.onclick = () => showSection('input');
    
    // Logika Drag and Drop titik di canvas editor
    editorCanvas.addEventListener('mousedown', (e) => {
        const rect = editorCanvas.getBoundingClientRect();
        const scale = editorCanvas.width / rect.width;
        const mouseX = (e.clientX - rect.left) * scale;
        const mouseY = (e.clientY - rect.top) * scale;
        
        for (let i = 0; i < editorPoints.length; i++) {
            const p = editorPoints[i];
            const dist = Math.sqrt(Math.pow(p.x - mouseX, 2) + Math.pow(p.y - mouseY, 2));
            if (dist < 20) { // Toleransi klik
                draggingPoint = i;
                break;
            }
        }
    });

    editorCanvas.addEventListener('mousemove', (e) => {
        if (draggingPoint === null) return;
        const rect = editorCanvas.getBoundingClientRect();
        const scale = editorCanvas.width / rect.width;
        editorPoints[draggingPoint].x = (e.clientX - rect.left) * scale;
        editorPoints[draggingPoint].y = (e.clientY - rect.top) * scale;
        drawOnEditorCanvas();
    });
    
    editorCanvas.addEventListener('mouseup', () => {
        draggingPoint = null;
    });
    editorCanvas.addEventListener('mouseleave', () => {
        draggingPoint = null;
    });
    
    // Proses Scan (Warp Perspective)
    buttons.scan.onclick = () => {
    showLoader(true);
    setTimeout(() => {
        // Bagian ini sama seperti sebelumnya, yaitu memproses gambar
        let src = cv.imread(originalImage);
        const width = Math.max(
            Math.hypot(editorPoints[0].x - editorPoints[1].x, editorPoints[0].y - editorPoints[1].y),
            Math.hypot(editorPoints[3].x - editorPoints[2].x, editorPoints[3].y - editorPoints[2].y)
        );
        const height = Math.max(
            Math.hypot(editorPoints[0].x - editorPoints[3].x, editorPoints[0].y - editorPoints[3].y),
            Math.hypot(editorPoints[1].x - editorPoints[2].x, editorPoints[1].y - editorPoints[2].y)
        );
        const srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [editorPoints[0].x, editorPoints[0].y, editorPoints[1].x, editorPoints[1].y, editorPoints[2].x, editorPoints[2].y, editorPoints[3].x, editorPoints[3].y]);
        const dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, width, 0, width, height, 0, height]);
        const M = cv.getPerspectiveTransform(srcTri, dstTri);
        let warped = new cv.Mat();
        cv.warpPerspective(src, warped, M, new cv.Size(width, height));
        
        // ---- LOGIKA BARU DIMULAI DARI SINI ----
        
        // 1. Simpan hasil scan ke canvas sementara untuk mendapatkan data gambar (data URL)
        const tempCanvas = document.createElement('canvas');
        cv.imshow(tempCanvas, warped);
        const imageDataUrl = tempCanvas.toDataURL('image/jpeg');

        // 2. Tambahkan data gambar tersebut ke dalam array "koleksi" halaman kita
        scannedPages.push(imageDataUrl);

        // 3. Panggil fungsi untuk memperbarui tampilan galeri dengan halaman baru
        updateGalleryView();

        // 4. Tampilkan bagian galeri sesi, bukan lagi bagian hasil akhir
        showSection('sessionGallery');
        
        // Membersihkan memori (sama seperti sebelumnya)
        src.delete(); M.delete(); warped.delete(); srcTri.delete(); dstTri.delete();
        showLoader(false);
    }, 50);
};
    
    // Logika Filter
    filterControls.addEventListener('click', (e) => {
        if(e.target.classList.contains('filter-btn')) {
            showLoader(true);
            setTimeout(() => { // Beri waktu UI untuk update loader
                const filter = e.target.dataset.filter;

                filterControls.querySelector('.active')?.classList.remove('active');
                e.target.classList.add('active');

                let src = cv.imread(originalImage);
                 const width = Math.max(
                    Math.hypot(editorPoints[0].x - editorPoints[1].x, editorPoints[0].y - editorPoints[1].y),
                    Math.hypot(editorPoints[3].x - editorPoints[2].x, editorPoints[3].y - editorPoints[2].y)
                );
                const height = Math.max(
                    Math.hypot(editorPoints[0].x - editorPoints[3].x, editorPoints[0].y - editorPoints[3].y),
                    Math.hypot(editorPoints[1].x - editorPoints[2].x, editorPoints[1].y - editorPoints[2].y)
                );
                const srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [editorPoints[0].x, editorPoints[0].y, editorPoints[1].x, editorPoints[1].y, editorPoints[2].x, editorPoints[2].y, editorPoints[3].x, editorPoints[3].y]);
                const dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, width, 0, width, height, 0, height]);
                const M = cv.getPerspectiveTransform(srcTri, dstTri);
                let warped = new cv.Mat();
                cv.warpPerspective(src, warped, M, new cv.Size(width, height));

                let finalImage = new cv.Mat();

                if (filter === 'grayscale') {
                    cv.cvtColor(warped, finalImage, cv.COLOR_RGBA2GRAY);
                } else if (filter === 'bw') {
                    cv.cvtColor(warped, finalImage, cv.COLOR_RGBA2GRAY);
                    cv.adaptiveThreshold(finalImage, finalImage, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, 11, 12);
                } else { // original
                    warped.copyTo(finalImage);
                }
                
                cv.imshow(resultCanvas, finalImage);
                downloadLink.href = resultCanvas.toDataURL('image/jpeg');
                
                src.delete(); M.delete(); warped.delete(); finalImage.delete(); srcTri.delete(); dstTri.delete();
                showLoader(false);
            }, 50);
        }
    });

    buttons.scanNew.onclick = () => showSection('input');

    // Inisialisasi tampilan awal
    showSection('input');
}
/**
 * Fungsi ini bertugas untuk menampilkan thumbnail dari setiap halaman
 * yang sudah di-scan ke dalam area galeri.
 */
function updateGalleryView() {
    // 1. Kosongkan galeri agar tidak ada gambar duplikat
    galleryThumbnails.innerHTML = ''; 

    // 2. Loop melalui setiap data gambar yang tersimpan di array scannedPages
    scannedPages.forEach((imageDataUrl, index) => {
        // 3. Buat elemen <img> baru untuk setiap gambar
        const imgElement = document.createElement('img');
        imgElement.src = imageDataUrl;
        imgElement.title = `Halaman ${index + 1}`; // Teks saat mouse diarahkan ke gambar

        // 4. Masukkan gambar tersebut ke dalam div galeri
        galleryThumbnails.appendChild(imgElement);
    });
}

// Menambahkan fungsi untuk tombol "Tambah Halaman Lagi"
buttons.addMore.onclick = () => {
    // Cukup kembalikan pengguna ke tampilan awal untuk scan/upload lagi
    showSection('input');
};

// Menambahkan fungsi untuk tombol "Selesai & Buat PDF"
buttons.finishPdf.onclick = () => {
    // Cek dulu apakah ada halaman yang sudah di-scan
    if (scannedPages.length === 0) {
        alert('Tidak ada halaman untuk dibuat PDF. Silakan pindai dokumen terlebih dahulu.');
        return;
    }

    showLoader(true); // Tampilkan ikon loading

    // setTimeout memberi waktu bagi browser untuk menampilkan loader sebelum proses berat dimulai
    setTimeout(() => {
        // Gunakan library jsPDF yang sudah kita muat dari CDN
        const { jsPDF } = window.jspdf;

        // Buat dokumen PDF baru dengan orientasi potret, satuan milimeter, dan ukuran A4
        const doc = new jsPDF('p', 'mm', 'a4');

        // Loop melalui setiap gambar yang ada di array scannedPages
        scannedPages.forEach((imageData, index) => {
            // Jika ini bukan halaman pertama, tambahkan halaman baru di PDF
            if (index > 0) {
                doc.addPage();
            }

            // Dapatkan properti gambar untuk menjaga rasio aspek
            const imgProps = doc.getImageProperties(imageData);
            const pdfWidth = doc.internal.pageSize.getWidth();
            const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;

            // Tambahkan gambar ke halaman PDF
            doc.addImage(imageData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
        });

        // Minta browser untuk mengunduh file PDF yang sudah dibuat
        doc.save('dokumen-hasil-scan.pdf');
        
        // Setelah selesai, reset semuanya untuk sesi berikutnya
        scannedPages = []; // Kosongkan array
        updateGalleryView(); // Kosongkan tampilan galeri
        showLoader(false); // Sembunyikan ikon loading
        showSection('input'); // Kembali ke tampilan awal
    }, 100);
};