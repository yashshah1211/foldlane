import QRCode from 'qrcode';
await QRCode.toFile('public/brand/lake-cafe-qr.png','FOLDLANE/1/DEMO/lake-cafe',{width:288,margin:4,errorCorrectionLevel:'M',color:{dark:'#15392F',light:'#FFFFFF'}});
