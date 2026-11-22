# Narration of the demo sound and video (Windows voices): make_media.py --speech calls it.
param([string]$Out, [string]$Lang = 'fr')
Add-Type -AssemblyName System.Speech
$voices = @{ 'fr' = 'Microsoft Hortense Desktop'; 'en' = 'Microsoft Zira Desktop' }
$texts = @{
  'fr' = @{
    'welcome' = "Bienvenue au laboratoire. Avant toute manipulation, enfilez votre blouse, vos lunettes de protection et vos gants. Repérez la douche de sécurité et le rince-œil les plus proches. En cas de doute, demandez au responsable de salle."
    'gowning' = "Protocole d'habillage. Un : charlotte et masque, on couvre d'abord cheveux et visage. Deux : la combinaison intégrale, sans qu'elle touche le sol. Trois : les surbottes, en passant le banc de séparation. Quatre : les gants et les lunettes, toujours en dernier."
  }
  'en' = @{
    'welcome' = "Welcome to the laboratory. Before any experiment, put on your lab coat, your safety glasses and your gloves. Locate the nearest safety shower and eyewash station. If in doubt, ask the room supervisor."
    'gowning' = "Gowning protocol. One: hair cover and mask, hair and face are covered first. Two: the full coverall, without letting it touch the floor. Three: overshoes, while crossing the bench. Four: gloves and goggles, always last."
  }
}
foreach ($k in $texts[$Lang].Keys) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $s.SelectVoice($voices[$Lang])
  $s.SetOutputToWaveFile((Join-Path $Out "$k.wav"))
  $s.Speak($texts[$Lang][$k])
  $s.Dispose()
}
"speech ok ($Lang)"
