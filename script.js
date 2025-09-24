document.addEventListener('DOMContentLoaded', function() {

    // --- CONFIGURATION ---
    const YOUTUBE_API_KEY = 'AIzaSyBZnX55wd2C-poD7WJr6CoK3Xom1TW6z6c';

    // --- DOM ELEMENTS ---
    const grid = document.querySelector('.grid');
    const quicksearch = document.getElementById('quicksearch');
    const clearFiltersButton = document.getElementById('clear-filters');
    const filterGroups = document.querySelectorAll('.filter-group .button-group');

    let iso; // Isotope instance
    let totalVideos = 0;

    // --- DATA FETCHING ---
    Papa.parse('videos.csv', {
        download: true,
        header: true,
        skipEmptyLines: true,
        complete: function(results) {
            fetchYouTubeData(results.data);
        }
    });

    function fetchYouTubeData(videoData) {
        const chunkSize = 50;
        const promises = [];
        for (let i = 0; i < videoData.length; i += chunkSize) {
            const chunk = videoData.slice(i, i + chunkSize);
            const videoIds = chunk.map(v => v['ID youtube']).join(',');
            const url = `https://www.googleapis.com/youtube/v3/videos?id=${videoIds}&part=snippet,contentDetails&key=${YOUTUBE_API_KEY}`;
            promises.push(fetch(url).then(response => response.json()));
        }

        Promise.all(promises)
            .then(results => {
                let allYoutubeItems = [];
                for (const data of results) {
                    if (data.error) {
                        console.error('YouTube API Error in chunk:', data.error.message);
                        grid.innerHTML = `<p>Error loading videos from YouTube: ${data.error.message}</p>`;
                        return;
                    }
                    if (data.items) {
                        allYoutubeItems = allYoutubeItems.concat(data.items);
                    }
                }

                let combinedData = videoData.map(csvItem => {
                    const youtubeItem = allYoutubeItems.find(ytItem => ytItem.id === csvItem['ID youtube']);
                    return { ...csvItem, ...youtubeItem };
                });

                const validData = combinedData.filter(item => item.snippet && item.contentDetails);
                totalVideos = validData.length;

                populateGrid(validData);
                setupIsotope(validData);
                updateFooterStats(true); // Restore initial call
            })
            .catch(error => {
                console.error('Error fetching YouTube data chunks:', error);
                grid.innerHTML = '<p>Error loading videos. Please check your network connection.</p>';
            });
    }

    function populateGrid(data) {
        let gridItems = '';
        data.forEach(item => {
            const title = item.snippet.title;
            const miniature = item.snippet.thumbnails.medium.url;
            const duration = formatDuration(item.contentDetails.duration);
            const rawTechTags = (item['tag technology'] || '').split(',').map(t => t.trim()).filter(t => t);
            const rawContentTags = (item['tag content'] || '').split(',').map(t => t.trim()).filter(t => t);
            const classTechTags = rawTechTags.map(slugify);
            const classContentTags = rawContentTags.map(slugify);

            gridItems += `
                <div class="grid-item ${classTechTags.join(' ')} ${classContentTags.join(' ')}">
                    <a href="https://www.youtube.com/watch?v=${item.id}" target="_blank">
                        <img src="${miniature}" alt="${title}">
                        <h4>${title}</h4>
                        <p>Duración: ${duration}</p>
                        <div class="tags">
                            <div class="tag-group technology-tags">
                                ${rawTechTags.map(t => `<span class="tag">${t}</span>`).join('')}
                            </div>
                            <div class="tag-group content-tags">
                                ${rawContentTags.map(t => `<span class="tag">${t}</span>`).join('')}
                            </div>
                        </div>
                    </a>
                </div>
            `;
        });
        grid.innerHTML = gridItems;
    }

    function setupIsotope(data) {
        iso = new Isotope(grid, {
            itemSelector: '.grid-item',
            layoutMode: 'masonry'
        });

        // UPDATE: Centralize footer updates by listening to Isotope's arrangeComplete event
        iso.on('arrangeComplete', function() {
            // This wrapper prevents event arguments from being passed to updateFooterStats
            updateFooterStats();
        });

        // --- FILTERING LOGIC ---

        let filters = {
            technology: new Set(),
            content: new Set()
        };

        const techFilters = [...new Set(data.flatMap(item => (item['tag technology'] || '').split(',')).map(tag => tag.trim()).filter(tag => tag))].sort();
        const contentFilters = [...new Set(data.flatMap(item => (item['tag content'] || '').split(',')).map(tag => tag.trim()).filter(tag => tag))].sort();

        populateFilterGroup(filterGroups[0], techFilters);
        populateFilterGroup(filterGroups[1], contentFilters);

        function applyFilters() {
            const techFiltersArr = Array.from(filters.technology);
            const contentFiltersArr = Array.from(filters.content);
            const allActiveFilters = [...techFiltersArr, ...contentFiltersArr];
            const filterValue = allActiveFilters.length > 0 ? allActiveFilters.join(',') : '*';
            iso.arrange({ filter: filterValue });
            updateActiveTags();
            // The arrangeComplete event will now handle the footer update
        }

        function updateActiveTags() {
            const activeTechSlugs = Array.from(filters.technology).map(f => f.substring(1));
            const activeContentSlugs = Array.from(filters.content).map(f => f.substring(1));
            const activeSlugs = new Set([...activeTechSlugs, ...activeContentSlugs]);
            grid.querySelectorAll('.tag').forEach(tagElement => {
                const tagSlug = slugify(tagElement.textContent);
                if (activeSlugs.size > 0 && activeSlugs.has(tagSlug)) {
                    tagElement.classList.add('is-active');
                } else {
                    tagElement.classList.remove('is-active');
                }
            });
        }

        document.querySelectorAll('.button-group button').forEach(button => {
            button.addEventListener('click', (event) => {
                const filterGroup = event.target.closest('[data-filter-group]').dataset.filterGroup;
                const filterValue = event.target.dataset.filter;
                const allButton = event.target.parentElement.querySelector('[data-filter="*"]');
                if (filterValue === '*') {
                    filters[filterGroup].clear();
                    event.target.parentElement.querySelectorAll('.is-checked').forEach(btn => btn.classList.remove('is-checked'));
                    allButton.classList.add('is-checked');
                } else {
                    if (filters[filterGroup].has(filterValue)) {
                        filters[filterGroup].delete(filterValue);
                        event.target.classList.remove('is-checked');
                    } else {
                        filters[filterGroup].add(filterValue);
                        event.target.classList.add('is-checked');
                    }
                    if (filters[filterGroup].size === 0) {
                        allButton.classList.add('is-checked');
                    } else {
                        allButton.classList.remove('is-checked');
                    }
                }
                applyFilters();
            });
        });

        quicksearch.addEventListener('keyup', () => {
            const searchValue = quicksearch.value.toLowerCase();
            iso.arrange({ filter: function(itemElem) { const title = itemElem.querySelector('h4').textContent.toLowerCase(); return title.includes(searchValue); } });
        });

        clearFiltersButton.addEventListener('click', () => {
            filters.technology.clear();
            filters.content.clear();
            document.querySelectorAll('.button-group button.is-checked').forEach(btn => btn.classList.remove('is-checked'));
            document.querySelectorAll('.button-group [data-filter="*"]').forEach(btn => btn.classList.add('is-checked'));
            quicksearch.value = '';
            applyFilters();
        });
    }

    // --- HELPER FUNCTIONS ---

    function updateFooterStats(isInitialLoad = false) {
        const statsElement = document.getElementById('video-stats');
        if (statsElement) {
            const filteredCount = isInitialLoad ? totalVideos : iso.filteredItems.length;
            statsElement.textContent = `Videos: ${totalVideos} totales, ${filteredCount} seleccionados`;
        }
    }

    function slugify(str) {
        const a = 'àáâäæãåāăąçćčđďèéêëēėęěğǵḧîïíīįìłḿñńǹňôöòóœøōõőṕŕřßśšşșťțûüùúūǘůűųẃẍÿýžźż·/_,:;'
        const b = 'aaaaaaaaaacccddeeeeeeeegghiiiiiilmnnnnoooooooooprrsssssttuuuuuuuuuwxyyzzz------'
        const p = new RegExp(a.split('').join('|'), 'g')
        return str.toString().toLowerCase()
            .replace(/\s+/g, '-')
            .replace(p, c => b.charAt(a.indexOf(c)))
            .replace(/&/g, '-and-')
            .replace(/[^\w\-]+/g, '')
            .replace(/\-\-+/g, '-')
            .replace(/^-+/, '')
            .replace(/-+$/, '');
    }

    function populateFilterGroup(group, filters) {
        let buttons = '';
        filters.forEach(filter => {
            buttons += `<button data-filter=".${slugify(filter)}">${filter}</button>`;
        });
        group.innerHTML += buttons;
    }

    function formatDuration(isoDuration) {
        const regex = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/;
        const matches = isoDuration.match(regex);
        const hours = matches[1] ? parseInt(matches[1], 10) : 0;
        const minutes = matches[2] ? parseInt(matches[2], 10) : 0;
        const seconds = matches[3] ? parseInt(matches[3], 10) : 0;
        return [hours, minutes, seconds].map(v => v < 10 ? '0' + v : v).filter((v, i) => v !== '00' || i > 0).join(':');
    }

    // --- THEME SWITCHER LOGIC ---
    const themeToggle = document.getElementById('theme-toggle');
    const currentTheme = localStorage.getItem('theme');

    function applyTheme(theme) {
        if (theme === 'light') {
            document.body.classList.add('light-mode');
            themeToggle.checked = true;
        } else {
            document.body.classList.remove('light-mode');
            themeToggle.checked = false;
        }
    }

    // Apply saved theme on initial load
    applyTheme(currentTheme);

    // Add listener for theme changes
    themeToggle.addEventListener('change', function() {
        let theme = 'dark';
        if (this.checked) {
            theme = 'light';
        }
        localStorage.setItem('theme', theme);
        applyTheme(theme);
    });

});
